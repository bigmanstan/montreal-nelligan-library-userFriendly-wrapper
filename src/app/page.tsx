'use client';

import { useState, useEffect } from 'react';
import styles from './page.module.css';

interface Book {
  id: string;
  title: string;
  author: string;
  coverUrl: string | null;
  format: string;
}

interface Loan {
  id: string;
  title: string;
  author: string;
  format: string;
  dueDate: string;
  dueDays: number;
  coverUrl: string | null;
  renewCount: number;
  canRenew: boolean;
  renewing?: boolean;
  renewed?: boolean;
}

interface Hold {
  title: string;
  status: string;
  type: string;
}

interface User {
  name: string;
  card: string;
}

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

export default function Home() {
  // Navigation & View Tabs
  const [activeTab, setActiveTab] = useState<'search' | 'account'>('search');

  // Search Catalog State
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Book[]>([]);
  const [isLoadingSearch, setIsLoadingSearch] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Authentication State
  const [showLogin, setShowLogin] = useState(false);
  const [barcode, setBarcode] = useState('');
  const [pin, setPin] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [sessionCookie, setSessionCookie] = useState<string | null>(null);

  // Account / Loans State
  const [loans, setLoans] = useState<Loan[]>([]);
  const [holds, setHolds] = useState<Hold[]>([]);
  const [fines, setFines] = useState('$0.00');
  const [isLoadingLoans, setIsLoadingLoans] = useState(false);
  const [loanSearchQuery, setLoanSearchQuery] = useState('');

  // Toasts
  const [toasts, setToasts] = useState<Toast[]>([]);

  const triggerToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  // Perform Catalog Search
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setIsLoadingSearch(true);
    setHasSearched(true);
    setResults([]);

    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { cache: 'no-store' });
      const data = await res.ok ? await res.json() : null;
      
      if (data && data.success) {
        setResults(data.results);
      } else {
        triggerToast(data?.error || 'Failed to fetch catalog results.', 'error');
      }
    } catch (error) {
      triggerToast('Server error while searching catalog.', 'error');
    } finally {
      setIsLoadingSearch(false);
    }
  };

  // Handle Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcode.trim() || !pin.trim()) return;

    setIsAuthenticating(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: barcode, pin })
      });
      const data = await res.json();

      if (data.success) {
        setUser(data.user);
        setSessionCookie(data.isDemo ? 'demo-session-active' : data.sessionCookie);
        sessionStorage.setItem('lib_barcode', barcode);
        sessionStorage.setItem('lib_pin', pin);
        setShowLogin(false);
        triggerToast(`Welcome back, ${data.user.name}!`, 'success');
        setActiveTab('account');
      } else {
        triggerToast(data.error || 'Authentication failed. Please verify details.', 'error');
      }
    } catch (error) {
      triggerToast('Error connecting to authentication service.', 'error');
    } finally {
      setIsAuthenticating(false);
    }
  };

  // Logout
  const handleLogout = () => {
    setUser(null);
    setSessionCookie(null);
    setLoans([]);
    setHolds([]);
    setFines('$0.00');
    setActiveTab('search');
    triggerToast('Logged out successfully.', 'info');
  };

  // Load Loans & Inventory
  const fetchLoansData = async () => {
    if (!sessionCookie) return;
    setIsLoadingLoans(true);

    const savedBarcode = sessionStorage.getItem('lib_barcode') || barcode;
    const savedPin = sessionStorage.getItem('lib_pin') || pin;

    try {
      const res = await fetch('/api/account/loans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionCookie,
          barcode: savedBarcode,
          pin: savedPin,
          isDemo: sessionCookie === 'demo-session-active'
        })
      });
      const data = await res.json();

      if (data.success) {
        setLoans(data.loans || []);
        setHolds(data.holds || []);
        setFines(data.fines || '$0.00');
        if (data.patronName) {
          setUser((prev) => prev ? { ...prev, name: data.patronName } : null);
        }
      } else {
        triggerToast(data.error || 'Failed to fetch account inventory.', 'error');
      }
    } catch (error) {
      triggerToast('Network error loading account inventory.', 'error');
    } finally {
      setIsLoadingLoans(false);
    }
  };

  useEffect(() => {
    if (sessionCookie) {
      fetchLoansData();
    }
  }, [sessionCookie]);

  // Handle Single Loan Renewal
  const handleRenew = async (loanId: string) => {
    setLoans((prev) =>
      prev.map((loan) => (loan.id === loanId ? { ...loan, renewing: true } : loan))
    );

    try {
      const res = await fetch('/api/account/renew', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionCookie,
          isDemo: sessionCookie === 'demo-session-active',
          loanId
        })
      });
      const data = await res.json();

      if (data.success) {
        setLoans((prev) =>
          prev.map((loan) => {
            if (loan.id === loanId) {
              return {
                ...loan,
                renewing: false,
                renewed: true,
                dueDate: data.newDueDate || 'Renewed',
                dueDays: data.newDueDays ?? 21,
                renewCount: loan.renewCount + 1,
                canRenew: false
              };
            }
            return loan;
          })
        );
        triggerToast('Item successfully renewed!', 'success');
      } else {
        setLoans((prev) =>
          prev.map((loan) => (loan.id === loanId ? { ...loan, renewing: false } : loan))
        );
        triggerToast(data.error || 'This item cannot be renewed at this time.', 'error');
      }
    } catch (error) {
      setLoans((prev) =>
        prev.map((loan) => (loan.id === loanId ? { ...loan, renewing: false } : loan))
      );
      triggerToast('Error submitting renewal request.', 'error');
    }
  };

  // Filter Loans based on local search
  const filteredLoans = loans.filter((loan) =>
    loan.title.toLowerCase().includes(loanSearchQuery.toLowerCase()) ||
    loan.author.toLowerCase().includes(loanSearchQuery.toLowerCase())
  );

  return (
    <main className={styles.main}>
      {/* Toast Manager */}
      <div className={styles.toastContainer}>
        {toasts.map((toast) => (
          <div key={toast.id} className={`${styles.toast} ${styles[toast.type]} animate-fade-in`}>
            <span>{toast.message}</span>
          </div>
        ))}
      </div>

      <div className="container">
        
        {/* Navigation & Header */}
        <header className={styles.navHeader}>
          <div className={styles.brand}>
            <span className={styles.brandIcon}>📚</span>
            <span className={styles.brandName}>Montreal <span className="text-gradient">Catalog</span></span>
          </div>

          <nav className={styles.tabNav}>
            <button 
              className={`${styles.navTabButton} ${activeTab === 'search' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('search')}
            >
              Search Books
            </button>
            
            {user && (
              <button 
                className={`${styles.navTabButton} ${activeTab === 'account' ? styles.activeTab : ''}`}
                onClick={() => setActiveTab('account')}
              >
                My Account
              </button>
            )}
          </nav>

          <div className={styles.userProfileBtn}>
            {user ? (
              <div className={styles.userInfoBox}>
                <span className={styles.userName}>{user.name}</span>
                <button className={styles.logoutBtn} onClick={handleLogout}>Logout</button>
              </div>
            ) : (
              <button className={styles.loginBtn} onClick={() => setShowLogin(true)}>Sign In</button>
            )}
          </div>
        </header>

        {/* Auth Modal Overlay */}
        {showLogin && (
          <div className={styles.modalOverlay} onClick={() => setShowLogin(false)}>
            <div className={`${styles.modalContent} animate-fade-in`} onClick={(e) => e.stopPropagation()}>
              <button className={styles.closeBtn} onClick={() => setShowLogin(false)}>×</button>
              <h2 className={styles.modalTitle}>Sign In to Your Account</h2>
              <p className={styles.modalSub}>Enter your Montreal Library barcode and password/PIN to synchronize.</p>
              
              <form onSubmit={handleLogin} className={styles.loginForm}>
                <div className={styles.formGroup}>
                  <label htmlFor="barcode">Library Barcode / Card Number</label>
                  <input 
                    type="text" 
                    id="barcode"
                    placeholder="e.g. 123456789" 
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    required
                  />
                </div>
                
                <div className={styles.formGroup}>
                  <label htmlFor="pin">PIN / Password</label>
                  <input 
                    type="password" 
                    id="pin"
                    placeholder="e.g. 1234" 
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    required
                  />
                </div>

                <div className={styles.demoTip}>
                  💡 <strong>Demo Account:</strong> Card: <code>123456789</code> / PIN: <code>1234</code>
                </div>

                <button 
                  type="submit" 
                  className={styles.loginSubmit}
                  disabled={isAuthenticating}
                >
                  {isAuthenticating ? 'Connecting to CAS...' : 'Sign In'}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Tab CONTENT 1: Catalog Search */}
        {activeTab === 'search' && (
          <div className={styles.tabContent}>
            <div className={styles.heroHeader}>
              <h1 className={`${styles.title} animate-fade-in`}>
                Montreal <span className="text-gradient">Library</span>
              </h1>
              <p className={`${styles.subtitle} animate-fade-in`} style={{ animationDelay: '0.1s' }}>
                A modern, lightning-fast wrapper for your local catalog.
              </p>
            </div>

            <div className={`${styles.searchContainer} animate-fade-in`} style={{ animationDelay: '0.2s', margin: '0 auto 4rem auto' }}>
              <form className={styles.searchForm} onSubmit={handleSearch}>
                <input 
                  type="text" 
                  className={styles.searchInput}
                  placeholder="Search for books, movies, authors..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button 
                  type="submit" 
                  className={styles.searchButton}
                  disabled={isLoadingSearch || !query.trim()}
                >
                  Search
                </button>
              </form>
            </div>

            {isLoadingSearch && (
              <div className={styles.loadingState}>
                <div className={styles.spinner}></div>
                <p>Searching the catalog...</p>
              </div>
            )}

            {!isLoadingSearch && hasSearched && results.length === 0 && (
              <div className={styles.emptyState}>
                No results found for "{query}". Try a different keyword.
              </div>
            )}

            {!isLoadingSearch && results.length > 0 && (
              <div className={styles.resultsGrid}>
                {results.map((book, index) => (
                  <div 
                    key={book.id} 
                    className={styles.bookCard}
                    style={{ animationDelay: `${index * 0.05}s` }}
                  >
                    <div className={styles.bookCoverPlaceholder}>
                      {book.coverUrl ? (
                        <img src={book.coverUrl} alt={book.title} className={styles.bookCover} />
                      ) : (
                        <span>No Cover</span>
                      )}
                    </div>
                    <div className={styles.bookInfo}>
                      <h3 className={styles.bookTitle}>{book.title}</h3>
                      <p className={styles.bookAuthor}>{book.author}</p>
                      <span className={styles.bookFormat}>{book.format}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab CONTENT 2: Accounts & Loans */}
        {activeTab === 'account' && user && (
          <div className={styles.tabContent}>
            
            {/* Patron Welcome Title */}
            <div className={styles.accountHeader}>
              <div>
                <h1 className={styles.patronWelcome}>Bonjour, {user.name}</h1>
                <p className={styles.patronCard}>Card Number: •••• •••• {user.card.slice(-4)}</p>
              </div>
              <button className={styles.refreshBtn} onClick={fetchLoansData} disabled={isLoadingLoans}>
                {isLoadingLoans ? 'Refreshing...' : '🔄 Refresh Data'}
              </button>
            </div>

            {/* Quick Metrics Panels */}
            <div className={styles.metricsGrid}>
              <div className={styles.metricCard}>
                <span className={styles.metricLabel}>Active Loans</span>
                <span className={styles.metricValue}>{loans.length}</span>
              </div>
              
              <div className={styles.metricCard}>
                <span className={styles.metricLabel}>Reservations / Holds</span>
                <span className={styles.metricValue}>{holds.length}</span>
              </div>

              <div className={`${styles.metricCard} ${fines !== '$0.00' ? styles.hasFines : ''}`}>
                <span className={styles.metricLabel}>Outstanding Fines</span>
                <span className={styles.metricValue}>{fines}</span>
              </div>
            </div>

            {/* Hold/Reservation list (Conditional) */}
            {holds.length > 0 && (
              <div className={styles.holdsSection}>
                <h2 className={styles.sectionTitle}>Ready / Incoming Holds</h2>
                <div className={styles.holdsList}>
                  {holds.map((hold, idx) => (
                    <div key={idx} className={styles.holdRow}>
                      <div className={styles.holdInfo}>
                        <span className={styles.holdBookTitle}>{hold.title}</span>
                        <span className={styles.holdBadge}>{hold.type}</span>
                      </div>
                      <span className={`${styles.holdStatus} ${hold.status.includes('Ready') ? styles.ready : styles.transit}`}>
                        {hold.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Checked Out Loans Manager */}
            <div className={styles.loansSection}>
              <div className={styles.loansHeaderRow}>
                <h2 className={styles.sectionTitle}>Checked Out Items</h2>
                <input 
                  type="text" 
                  className={styles.loanSearchInput}
                  placeholder="Filter your loans..."
                  value={loanSearchQuery}
                  onChange={(e) => setLoanSearchQuery(e.target.value)}
                />
              </div>

              {isLoadingLoans ? (
                <div className={styles.loadingState}>
                  <div className={styles.spinner}></div>
                  <p>Syncing loans inventory...</p>
                </div>
              ) : filteredLoans.length === 0 ? (
                <div className={styles.emptyState}>
                  {loanSearchQuery ? 'No checkouts match your filter query.' : 'You have no active checkouts.'}
                </div>
              ) : (
                <div className={styles.loansGrid}>
                  {filteredLoans.map((loan) => {
                    // Determine loan status classification
                    let statusClass = styles.loanSafe;
                    let statusLabel = 'Safe';
                    if (loan.dueDays < 0) {
                      statusClass = styles.loanOverdue;
                      statusLabel = `OVERDUE BY ${Math.abs(loan.dueDays)} DAYS`;
                    } else if (loan.dueDays <= 5) {
                      statusClass = styles.loanWarning;
                      statusLabel = `DUE IN ${loan.dueDays} DAYS`;
                    } else {
                      statusLabel = `Due in ${loan.dueDays} days`;
                    }

                    return (
                      <div key={loan.id} className={`${styles.loanCard} ${loan.dueDays < 0 ? styles.overdueCardBorder : ''}`}>
                        <div className={styles.loanCoverCol}>
                          <div className={styles.loanCoverPlaceholder}>
                            {loan.coverUrl ? (
                              <img src={loan.coverUrl} alt={loan.title} className={styles.loanCoverImg} />
                            ) : (
                              <span>No Cover</span>
                            )}
                          </div>
                        </div>

                        <div className={styles.loanDetailsCol}>
                          <div className={styles.loanMeta}>
                            <h3 className={styles.loanTitle}>{loan.title}</h3>
                            <p className={styles.loanAuthor}>{loan.author}</p>
                            <span className={styles.loanFormatBadge}>{loan.format}</span>
                          </div>

                          <div className={styles.loanDueSection}>
                            <span className={`${styles.loanStatusBadge} ${statusClass}`}>{statusLabel}</span>
                            <span className={styles.loanDateString}>Due: {loan.dueDate}</span>
                          </div>

                          <div className={styles.loanActionRow}>
                            {loan.renewed ? (
                              <span className={styles.renewedIndicator}>✓ Renewed ({loan.renewCount})</span>
                            ) : loan.canRenew ? (
                              <button 
                                className={styles.renewBtn} 
                                onClick={() => handleRenew(loan.id)}
                                disabled={loan.renewing}
                              >
                                {loan.renewing ? 'Renewing...' : 'Renew Loan'}
                              </button>
                            ) : (
                              <span className={styles.cannotRenewIndicator}>Cannot Renew</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>
        )}

      </div>
    </main>
  );
}
