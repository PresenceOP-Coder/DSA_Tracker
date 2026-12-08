package db

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"time"
)

var ValidAIProviders = map[string]bool{
	"anthropic": true,
	"openai":    true,
	"gemini":    true,
}

type UserAISettings struct {
	UserID    string    `json:"-"`
	Provider  string    `json:"provider"`
	APIKey    string    `json:"-"`
	MaskedKey string    `json:"masked_key"`
	Model     string    `json:"model"`
	UpdatedAt time.Time `json:"updated_at"`
}

func encryptionKey() [32]byte {
	seed := strings.TrimSpace(os.Getenv("DSA_ENCRYPTION_KEY"))
	if seed == "" {
		seed = strings.TrimSpace(os.Getenv("SUPABASE_JWT_SECRET"))
	}
	if seed == "" {
		seed = strings.TrimSpace(os.Getenv("DATABASE_URL"))
	}
	if seed == "" {
		seed = "dsa-mistake-journal-local-dev-key"
	}
	return sha256.Sum256([]byte("dsa-journal-ai-key:" + seed))
}

func encryptSecret(plaintext string) ([]byte, error) {
	key := encryptionKey()
	block, err := aes.NewCipher(key[:])
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	return gcm.Seal(nonce, nonce, []byte(plaintext), nil), nil
}

func decryptSecret(ciphertext []byte) (string, error) {
	key := encryptionKey()
	block, err := aes.NewCipher(key[:])
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	if len(ciphertext) < gcm.NonceSize() {
		return "", errors.New("corrupted encrypted secret")
	}
	nonce := ciphertext[:gcm.NonceSize()]
	data := ciphertext[gcm.NonceSize():]
	plain, err := gcm.Open(nil, nonce, data, nil)
	if err != nil {
		return "", err
	}
	return string(plain), nil
}

func MaskAPIKey(key string) string {
	k := strings.TrimSpace(key)
	if len(k) <= 8 {
		return "****"
	}
	return k[:6] + "..." + k[len(k)-4:]
}

func (s *Store) SaveUserAISettings(ctx context.Context, userID, provider, apiKey, modelName string) (*UserAISettings, error) {
	userID = normUser(userID)
	provider = strings.ToLower(strings.TrimSpace(provider))
	if !ValidAIProviders[provider] {
		return nil, fmt.Errorf("%w: unsupported provider %q (use anthropic, openai, or gemini)", ErrValidation, provider)
	}
	apiKey = strings.TrimSpace(apiKey)
	if len(apiKey) < 8 {
		return nil, fmt.Errorf("%w: API key looks too short", ErrValidation)
	}
	modelName = strings.TrimSpace(modelName)

	enc, err := encryptSecret(apiKey)
	if err != nil {
		return nil, err
	}
	masked := MaskAPIKey(apiKey)
	now := time.Now().UTC()

	if _, err := s.db.ExecContext(ctx,
		s.q(`INSERT INTO user_ai_settings (user_id, provider, api_key_enc, masked_key, model, updated_at)
		VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT (user_id) DO UPDATE SET
			provider = excluded.provider,
			api_key_enc = excluded.api_key_enc,
			masked_key = excluded.masked_key,
			model = excluded.model,
			updated_at = excluded.updated_at`),
		userID, provider, enc, masked, nullString(modelName), now,
	); err != nil {
		return nil, err
	}

	return &UserAISettings{
		UserID:    userID,
		Provider:  provider,
		APIKey:    apiKey,
		MaskedKey: masked,
		Model:     modelName,
		UpdatedAt: now,
	}, nil
}

func (s *Store) GetUserAISettings(ctx context.Context, userID string) (*UserAISettings, error) {
	userID = normUser(userID)
	var (
		out       UserAISettings
		enc       []byte
		modelNull sql.NullString
	)
	err := s.db.QueryRowContext(ctx,
		s.q(`SELECT user_id, provider, api_key_enc, masked_key, model, updated_at
		FROM user_ai_settings
		WHERE user_id = ?`),
		userID,
	).Scan(&out.UserID, &out.Provider, &enc, &out.MaskedKey, &modelNull, &out.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	plain, err := decryptSecret(enc)
	if err != nil {
		return nil, err
	}
	out.APIKey = plain
	out.Model = modelNull.String
	return &out, nil
}

func (s *Store) DeleteUserAISettings(ctx context.Context, userID string) error {
	userID = normUser(userID)
	_, err := s.db.ExecContext(ctx, s.q(`DELETE FROM user_ai_settings WHERE user_id = ?`), userID)
	return err
}
