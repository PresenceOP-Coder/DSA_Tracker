package auth

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const DefaultLocalUserID = "local"

type ctxKey struct{}

// UserIDFromContext returns the authenticated user ID from ctx, defaulting to "local".
func UserIDFromContext(ctx context.Context) string {
	if v, ok := ctx.Value(ctxKey{}).(string); ok && strings.TrimSpace(v) != "" {
		return v
	}
	return DefaultLocalUserID
}

// WithUserID attaches userID to ctx (primarily useful in tests).
func WithUserID(ctx context.Context, userID string) context.Context {
	return context.WithValue(ctx, ctxKey{}, userID)
}

type jwkKey struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	Crv string `json:"crv"`
	X   string `json:"x"`
	Y   string `json:"y"`
	N   string `json:"n"`
	E   string `json:"e"`
}

type Verifier struct {
	supabaseURL   string
	anonKey       string
	jwtSecret     string
	jwksURL       string
	allowedEmails map[string]bool
	httpClient    *http.Client

	mu        sync.RWMutex
	keys      map[string]any
	fetchedAt time.Time
}

func NewSupabaseVerifierFromEnv() *Verifier {
	supaURL := strings.TrimRight(strings.TrimSpace(os.Getenv("SUPABASE_URL")), "/")
	supaURL = strings.TrimSuffix(supaURL, "/rest/v1")
	anonKey := strings.TrimSpace(os.Getenv("SUPABASE_ANON_KEY"))
	if anonKey == "" {
		anonKey = strings.TrimSpace(os.Getenv("SUPABASE_PUBLISHABLE_KEY"))
	}
	jwtSecret := strings.TrimSpace(os.Getenv("SUPABASE_JWT_SECRET"))

	allowed := make(map[string]bool)
	for _, raw := range strings.Split(os.Getenv("DSA_ALLOWED_EMAILS"), ",") {
		em := strings.ToLower(strings.TrimSpace(raw))
		if em != "" {
			allowed[em] = true
		}
	}

	jwksURL := ""
	if supaURL != "" {
		jwksURL = supaURL + "/auth/v1/.well-known/jwks.json"
	}

	return &Verifier{
		supabaseURL:   supaURL,
		anonKey:       anonKey,
		jwtSecret:     jwtSecret,
		jwksURL:       jwksURL,
		allowedEmails: allowed,
		httpClient:    &http.Client{Timeout: 8 * time.Second},
		keys:          make(map[string]any),
	}
}

// Enabled reports whether Supabase Auth enforcement is configured.
func (v *Verifier) Enabled() bool {
	if v == nil {
		return false
	}
	return v.jwtSecret != "" || (v.supabaseURL != "" && v.anonKey != "")
}

func (v *Verifier) SupabaseURL() string {
	if v == nil {
		return ""
	}
	return v.supabaseURL
}

func (v *Verifier) AnonKey() string {
	if v == nil {
		return ""
	}
	return v.anonKey
}

func (v *Verifier) VerifyToken(ctx context.Context, tokenStr string) (string, error) {
	sub, _, err := v.VerifyClaims(ctx, tokenStr)
	return sub, err
}

func (v *Verifier) VerifyClaims(ctx context.Context, tokenStr string) (string, string, error) {
	tokenStr = strings.TrimSpace(tokenStr)
	if tokenStr == "" {
		return "", "", errors.New("missing bearer token")
	}

	parser := jwt.NewParser(jwt.WithExpirationRequired())
	tok, err := parser.Parse(tokenStr, func(t *jwt.Token) (any, error) {
		switch t.Method.(type) {
		case *jwt.SigningMethodHMAC:
			if v.jwtSecret == "" {
				return nil, errors.New("HS256 token received but SUPABASE_JWT_SECRET is not set")
			}
			return []byte(v.jwtSecret), nil
		case *jwt.SigningMethodECDSA, *jwt.SigningMethodRSA:
			if v.jwksURL == "" {
				return nil, errors.New("asymmetric token received but SUPABASE_URL is not set")
			}
			kid, _ := t.Header["kid"].(string)
			return v.lookupJWK(ctx, kid)
		default:
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
	})
	if err != nil {
		return "", "", err
	}
	if !tok.Valid {
		return "", "", errors.New("invalid token")
	}
	sub, err := tok.Claims.GetSubject()
	if err != nil || strings.TrimSpace(sub) == "" {
		return "", "", errors.New("token missing subject (sub)")
	}
	email := ""
	if claimsMap, ok := tok.Claims.(jwt.MapClaims); ok {
		if rawEmail, ok := claimsMap["email"].(string); ok {
			email = strings.ToLower(strings.TrimSpace(rawEmail))
		}
	}
	return sub, email, nil
}

func (v *Verifier) lookupJWK(ctx context.Context, kid string) (any, error) {
	v.mu.RLock()
	key, ok := v.keys[kid]
	fresh := time.Since(v.fetchedAt) < 15*time.Minute
	v.mu.RUnlock()
	if ok && fresh {
		return key, nil
	}

	if err := v.refreshJWKS(ctx); err != nil {
		if ok {
			return key, nil
		}
		return nil, err
	}

	v.mu.RLock()
	defer v.mu.RUnlock()
	if kid != "" {
		if k, found := v.keys[kid]; found {
			return k, nil
		}
		return nil, fmt.Errorf("signing key %q not found in JWKS", kid)
	}
	for _, k := range v.keys {
		return k, nil
	}
	return nil, errors.New("no keys available in JWKS")
}

func (v *Verifier) refreshJWKS(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.jwksURL, nil)
	if err != nil {
		return err
	}
	resp, err := v.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("fetch JWKS status %d", resp.StatusCode)
	}

	var doc struct {
		Keys []jwkKey `json:"keys"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&doc); err != nil {
		return err
	}

	parsed := make(map[string]any, len(doc.Keys))
	for _, k := range doc.Keys {
		pub, err := parseJWKPublicKey(k)
		if err == nil && k.Kid != "" {
			parsed[k.Kid] = pub
		}
	}

	v.mu.Lock()
	v.keys = parsed
	v.fetchedAt = time.Now()
	v.mu.Unlock()
	return nil
}

func parseJWKPublicKey(k jwkKey) (any, error) {
	switch k.Kty {
	case "EC":
		xb, err := base64.RawURLEncoding.DecodeString(k.X)
		if err != nil {
			return nil, err
		}
		yb, err := base64.RawURLEncoding.DecodeString(k.Y)
		if err != nil {
			return nil, err
		}
		var curve elliptic.Curve
		switch k.Crv {
		case "P-256":
			curve = elliptic.P256()
		case "P-384":
			curve = elliptic.P384()
		case "P-521":
			curve = elliptic.P521()
		default:
			return nil, fmt.Errorf("unsupported EC curve %q", k.Crv)
		}
		return &ecdsa.PublicKey{
			Curve: curve,
			X:     new(big.Int).SetBytes(xb),
			Y:     new(big.Int).SetBytes(yb),
		}, nil
	case "RSA":
		nb, err := base64.RawURLEncoding.DecodeString(k.N)
		if err != nil {
			return nil, err
		}
		eb, err := base64.RawURLEncoding.DecodeString(k.E)
		if err != nil {
			return nil, err
		}
		exp := int(new(big.Int).SetBytes(eb).Int64())
		if exp <= 0 {
			exp = 65537
		}
		return &rsa.PublicKey{
			N: new(big.Int).SetBytes(nb),
			E: exp,
		}, nil
	default:
		return nil, fmt.Errorf("unsupported JWK type %q", k.Kty)
	}
}

// Middleware enforces Supabase JWT authentication when v.Enabled() is true.
// Otherwise it falls back to DefaultLocalUserID ("local") for friction-free local usage.
func (v *Verifier) Middleware(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !v.Enabled() {
			next(w, r.WithContext(WithUserID(r.Context(), DefaultLocalUserID)))
			return
		}

		authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
		if !strings.HasPrefix(strings.ToLower(authHeader), "bearer ") {
			writeUnauthorized(w, "missing authorization bearer token")
			return
		}
		tokenStr := strings.TrimSpace(authHeader[len("bearer "):])
		userID, email, err := v.VerifyClaims(r.Context(), tokenStr)
		if err != nil {
			writeAuthErr(w, http.StatusUnauthorized, "invalid or expired session token")
			return
		}
		if len(v.allowedEmails) > 0 && !v.allowedEmails[email] {
			writeAuthErr(w, http.StatusForbidden, "access restricted to allowlisted accounts")
			return
		}

		next(w, r.WithContext(WithUserID(r.Context(), userID)))
	}
}

func writeUnauthorized(w http.ResponseWriter, msg string) {
	writeAuthErr(w, http.StatusUnauthorized, msg)
}

func writeAuthErr(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
