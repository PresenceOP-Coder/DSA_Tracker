package auth

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestVerifyHS256AndMiddleware(t *testing.T) {
	secret := "super-secret-supabase-jwt-key"
	v := &Verifier{
		jwtSecret:  secret,
		httpClient: &http.Client{Timeout: 2 * time.Second},
		keys:       make(map[string]any),
	}

	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub": "user-uuid-123",
		"exp": time.Now().Add(time.Hour).Unix(),
	})
	signed, err := tok.SignedString([]byte(secret))
	if err != nil {
		t.Fatalf("sign jwt: %v", err)
	}

	// Valid request passes userID into context.
	var gotUser string
	h := v.Middleware(func(w http.ResponseWriter, r *http.Request) {
		gotUser = UserIDFromContext(r.Context())
		w.WriteHeader(http.StatusOK)
	})

	req := httptest.NewRequest(http.MethodGet, "/api/attempts", nil)
	req.Header.Set("Authorization", "Bearer "+signed)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || gotUser != "user-uuid-123" {
		t.Fatalf("expected 200 and user-uuid-123, got %d %q", rec.Code, gotUser)
	}

	// Missing token returns 401.
	unauthReq := httptest.NewRequest(http.MethodGet, "/api/attempts", nil)
	unauthRec := httptest.NewRecorder()
	h.ServeHTTP(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", unauthRec.Code)
	}
}

func TestVerifyES256ViaJWKS(t *testing.T) {
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("generate ec key: %v", err)
	}

	jwksSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"keys": []map[string]string{
				{
					"kty": "EC",
					"kid": "test-kid-1",
					"crv": "P-256",
					"x":   base64.RawURLEncoding.EncodeToString(priv.PublicKey.X.Bytes()),
					"y":   base64.RawURLEncoding.EncodeToString(priv.PublicKey.Y.Bytes()),
				},
			},
		})
	}))
	defer jwksSrv.Close()

	v := &Verifier{
		supabaseURL: "https://example.supabase.co",
		anonKey:     "anon-key",
		jwksURL:     jwksSrv.URL,
		httpClient:  jwksSrv.Client(),
		keys:        make(map[string]any),
	}

	tok := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.MapClaims{
		"sub": "user-ec-456",
		"exp": time.Now().Add(time.Hour).Unix(),
	})
	tok.Header["kid"] = "test-kid-1"
	signed, err := tok.SignedString(priv)
	if err != nil {
		t.Fatalf("sign es256: %v", err)
	}

	sub, err := v.VerifyToken(context.Background(), signed)
	if err != nil {
		t.Fatalf("VerifyToken: %v", err)
	}
	if sub != "user-ec-456" {
		t.Fatalf("expected user-ec-456, got %q", sub)
	}
}

func TestAllowedEmailsGate(t *testing.T) {
	secret := "allowlist-test-secret"
	v := &Verifier{
		jwtSecret:     secret,
		allowedEmails: map[string]bool{"owner@example.com": true},
		httpClient:    &http.Client{Timeout: 2 * time.Second},
		keys:          make(map[string]any),
	}

	signWithEmail := func(email string) string {
		tok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
			"sub":   "uuid-1",
			"email": email,
			"exp":   time.Now().Add(time.Hour).Unix(),
		})
		s, err := tok.SignedString([]byte(secret))
		if err != nil {
			t.Fatalf("sign: %v", err)
		}
		return s
	}

	h := v.Middleware(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	// Allowed email -> 200.
	okReq := httptest.NewRequest(http.MethodGet, "/api/attempts", nil)
	okReq.Header.Set("Authorization", "Bearer "+signWithEmail("Owner@Example.com"))
	okRec := httptest.NewRecorder()
	h.ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for allowlisted email, got %d", okRec.Code)
	}

	// Unlisted email -> 403.
	denyReq := httptest.NewRequest(http.MethodGet, "/api/attempts", nil)
	denyReq.Header.Set("Authorization", "Bearer "+signWithEmail("stranger@example.com"))
	denyRec := httptest.NewRecorder()
	h.ServeHTTP(denyRec, denyReq)
	if denyRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-allowlisted email, got %d", denyRec.Code)
	}
}
