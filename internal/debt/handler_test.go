package debt

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/andreachico/go-expense-tracker/internal/auth"
)

func TestDueDayLifecycle(t *testing.T) {
	mux := http.NewServeMux()
	NewHandler(NewMemoryStore()).Register(mux)
	request := func(method, path, body string, wantStatus, wantDueDay int) {
		t.Helper()
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(method, path, strings.NewReader(body)))
		if rec.Code != wantStatus {
			t.Fatalf("%s %s: status = %d, want %d: %s", method, path, rec.Code, wantStatus, rec.Body.String())
		}
		if wantStatus >= 400 {
			return
		}
		var got Debt
		if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
			t.Fatal(err)
		}
		if got.DueDay != wantDueDay {
			t.Fatalf("%s %s: dueDay = %d, want %d", method, path, got.DueDay, wantDueDay)
		}
	}

	request("POST", "/debts", `{"kind":"installment","name":"Laptop","totalAmount":120,"monthlyRate":10,"termMonths":12,"startMonth":"2026-01","dueDay":31}`, http.StatusCreated, 31)
	request("GET", "/debts/1", "", http.StatusOK, 31)
	request("PATCH", "/debts/1", `{"paidMonths":1}`, http.StatusOK, 31)
	request("PUT", "/debts/1", `{"name":"Laptop","totalAmount":120,"monthlyRate":10,"termMonths":12,"startMonth":"2026-01","dueDay":15}`, http.StatusOK, 15)
	request("PUT", "/debts/1", `{"name":"Laptop","totalAmount":120,"monthlyRate":10,"termMonths":12,"startMonth":"2026-01"}`, http.StatusOK, 15)
	request("PUT", "/debts/1", `{"name":"Laptop","totalAmount":120,"monthlyRate":10,"termMonths":12,"startMonth":"2026-01","dueDay":0}`, http.StatusOK, 0)
	for _, day := range []int{-1, 32} {
		request("POST", "/debts", fmt.Sprintf(`{"kind":"onetime","name":"Bill","totalAmount":50,"startMonth":"2026-02","dueDay":%d}`, day), http.StatusBadRequest, 0)
	}
	request("POST", "/debts", `{"kind":"onetime","name":"Bill","totalAmount":50,"startMonth":"2026-02","dueDay":29}`, http.StatusBadRequest, 0)
	request("POST", "/debts", `{"kind":"onetime","name":"Bill","totalAmount":50,"startMonth":"2028-02","dueDay":29}`, http.StatusCreated, 29)
	request("POST", "/debts", `{"kind":"onetime","name":"Legacy","totalAmount":50,"startMonth":"2026-02"}`, http.StatusCreated, 0)
}

func TestDueDayMemoryStoreUserIsolation(t *testing.T) {
	store := NewMemoryStore()
	owner := auth.WithUserID(context.Background(), 1)
	other := auth.WithUserID(context.Background(), 2)
	created, err := store.Create(owner, Debt{Kind: KindOneTime, Name: "Bill", TotalAmount: 10, MonthlyRate: 10, TermMonths: 1, StartMonth: "2026-12", DueDay: 18})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.Get(other, created.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another user reading debt: %v", err)
	}
	if _, err := store.Update(other, created.ID, Debt{DueDay: 1}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another user updating debt: %v", err)
	}
	got, err := store.Get(owner, created.ID)
	if err != nil || got.DueDay != 18 {
		t.Fatalf("owner's debt = %+v, error = %v", got, err)
	}
}
