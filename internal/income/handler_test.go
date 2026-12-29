package income

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/andreachico/go-expense-tracker/internal/auth"
)

func TestListSupportsAllMonthsAndMonthFilter(t *testing.T) {
	store := NewMemoryStore()
	ctx := auth.WithUserID(context.Background(), 7)
	for _, item := range []Income{
		{Source: "Salary", Amount: 100, Month: "2026-01"},
		{Source: "Bonus", Amount: 50, Month: "2026-02"},
	} {
		if _, err := store.Create(ctx, item); err != nil {
			t.Fatalf("create income: %v", err)
		}
	}

	mux := http.NewServeMux()
	NewHandler(store).Register(mux)
	request := func(path string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, path, nil).WithContext(ctx)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}

	all := request("/income")
	if all.Code != http.StatusOK {
		t.Fatalf("GET /income status = %d, want %d", all.Code, http.StatusOK)
	}
	var allItems []Income
	if err := json.Unmarshal(all.Body.Bytes(), &allItems); err != nil {
		t.Fatalf("decode all-month response: %v", err)
	}
	if len(allItems) != 2 {
		t.Fatalf("GET /income returned %d items, want 2", len(allItems))
	}

	month := request("/income?month=2026-02")
	if month.Code != http.StatusOK {
		t.Fatalf("GET /income?month=2026-02 status = %d, want %d", month.Code, http.StatusOK)
	}
	var monthItems []Income
	if err := json.Unmarshal(month.Body.Bytes(), &monthItems); err != nil {
		t.Fatalf("decode month response: %v", err)
	}
	if len(monthItems) != 1 || monthItems[0].Month != "2026-02" {
		t.Fatalf("month-filtered response = %#v, want one item for 2026-02", monthItems)
	}

	invalid := request("/income?month=invalid")
	if invalid.Code != http.StatusBadRequest {
		t.Fatalf("invalid month status = %d, want %d", invalid.Code, http.StatusBadRequest)
	}
}
