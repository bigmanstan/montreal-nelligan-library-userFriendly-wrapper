# 📚 Montreal Library - User-Friendly Wrapper

A premium, glassmorphic Next.js web application wrapping the legacy Montreal library catalog (**Nelligan**). This wrapper bridges the gap between the library's traditional, outdated WebPAC portal and a high-end, responsive modern user experience.

Developed with sleek styling, smooth animations, and robust scraping endpoints, the dashboard presents a beautiful visual summary of your library card status, active loans, and reservations.

---

## ✨ Features Implemented

### 🔒 1. Secure CAS Authentication Scraper
- Seamlessly logs in through the Montreal Library **Central Authentication Service (CAS)**.
- Proxies user card credentials securely to retrieve authorization dynamic tokens (`lt`) and session cookies.
- Keeps credentials safe: login is handled purely in-memory and returns session credentials directly to the browser securely.

### 🖼️ 2. Dynamic Book Cover Resolution (Encore URL Parsing)
- legacy records with opaque system IDs are automatically resolved by fetching catalog records.
- Extracts high-quality book thumbnails using Encore dynamic asset selectors to replace generic "No Cover" placeholders with beautiful actual book covers.

### 💼 3. Premium Glassmorphic Dashboard
- **Welcome HUD**: Personalized greeting showing card information.
- **Metric Widgets**: Real-time counter metrics for **Items Checked Out**, **Active Holds**, and **Accumulated Fines** ($0.00 flags).
- **Loan Cards with Pulsing Overdue Rings**:
  - Overdue books are styled with a glowing red alarm ring.
  - Near-due items are highlighted in warm amber warnings.
  - Normal loans display clean green accents.
- **Inline Renewals**: Triggering "Renew Loan" fires an elegant loading spinner, performs the background scraping action, and extends the due date on the fly with custom toast notifications.
- **Live Search Filtering**: Filter through checkout records instantly in the UI.

### 🧪 4. Zero-Config Demo Mode Sandbox
- Test and experience the entire application instantly without inputting real library card numbers!
- **Demo Credentials**:
  - **Card Number**: `123456789`
  - **PIN/Password**: `1234`
- Includes high-fidelity simulated overdue loans, holds, fines, and fully functional interactive renewal actions.

---

## 🛠️ Tech Stack

- **Frontend**: Next.js 14, React, Vanilla CSS (Premium Glassmorphism & custom HSL colors)
- **Backend API & Web Scraper**: Next.js Route Handlers, Custom cookie parser (`parseAndCleanCookies`), HTML parsing engines
- **Styling**: Sleek Vanilla CSS with smooth transitions and CSS-pulsing indicators
- **Icons & Assets**: Custom SVG dynamic indicators

---

## 🚀 Running Locally

1. **Clone the repository**:
   ```bash
   git clone https://github.com/bigmanstan/montreal-nelligan-library-userFriendly-wrapper.git
   cd montreal-nelligan-library-userFriendly-wrapper
   ```

2. **Install Dependencies**:
   ```bash
   npm install
   ```

3. **Run the Development Server**:
   ```bash
   npm run dev
   ```

4. Open **[http://localhost:3000](http://localhost:3000)** in your browser to experience the dashboard!

---

## 🗺️ Next Steps & Roadmap

Here are the planned features and areas of improvement for the upcoming version releases:

### 🔍 1. Interactive Catalog Search Page
- Fully implement the **Search Books** tab with a high-fidelity catalog search query.
- Parse search results from Nelligan and show filters (Format, Language, Availability).

### 🔔 2. Due Date Notifications (Push & Email)
- Background worker option or client-side calendar exports to remind users 3 days before any book is due to completely avoid library fines.

### 📦 3. Holds & Reservations Manager
- Allow placing a hold on checked-out books directly inside the dashboard.
- Display detailed estimated queue position for active reservations.

### 🌓 4. Universal Dark Mode & Themes
- Toggle between the classic premium deep glassmorphism and a crisp, light glass theme.

---

*Made with ❤️ for Montreal book lovers.*
