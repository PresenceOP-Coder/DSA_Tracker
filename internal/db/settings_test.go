package db

import (
	"context"
	"errors"
	"testing"
)

func TestUserAISettingsEncryptionAndIsolation(t *testing.T) {
	store, cleanup := newTestStore(t)
	defer cleanup()
	ctx := context.Background()

	saved, err := store.SaveUserAISettings(ctx, "user-1", "openai", "sk-proj-secret-12345678", "gpt-4o-mini")
	if err != nil {
		t.Fatalf("save settings: %v", err)
	}
	if saved.MaskedKey == "sk-proj-secret-12345678" || saved.MaskedKey == "" {
		t.Fatalf("expected masked key, got %q", saved.MaskedKey)
	}

	got, err := store.GetUserAISettings(ctx, "user-1")
	if err != nil {
		t.Fatalf("get settings: %v", err)
	}
	if got.Provider != "openai" || got.APIKey != "sk-proj-secret-12345678" || got.Model != "gpt-4o-mini" {
		t.Fatalf("unexpected decrypted settings: %+v", got)
	}

	// User 2 does not see User 1's key.
	if _, err := store.GetUserAISettings(ctx, "user-2"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound for user-2, got %v", err)
	}

	// Delete clears it.
	if err := store.DeleteUserAISettings(ctx, "user-1"); err != nil {
		t.Fatalf("delete settings: %v", err)
	}
	if _, err := store.GetUserAISettings(ctx, "user-1"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound after delete, got %v", err)
	}
}
