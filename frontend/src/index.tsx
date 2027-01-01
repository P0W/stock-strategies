import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import "@fontsource-variable/inter";
import "./styles.css";
import { logout } from "./api";
import { SessionProvider, store, useSession } from "./session";
import { MomentumProvider } from "./useMomentum";
import { Icon, IconName } from "./ui";
import { LoginPage, RegisterPage } from "./pages/SignIn";
import { MomentumPage } from "./pages/Momentum";
import { PracticePage, SmallcasePage } from "./pages/Smallcase";
import { StockBallsPage } from "./pages/StockBalls";
import { RebalancePage } from "./pages/Rebalance";
import { BrokerCallsPage } from "./pages/BrokerCalls";
import { AccountPage } from "./pages/Account";

// Flask already answers /profile, /portfolio and /rebalance/..., so pages avoid those addresses.
const PAGES: [path: string, title: string, icon: IconName][] = [
  ["/momentum", "Momentum", "momentum"],
  ["/stock-balls", "Stock Balls", "balls"],
  ["/csv-rebalance", "Rebalance", "swap"],
  ["/broker-calls", "Broker calls", "news"],
];

const savedTheme = () => store.get("theme") ??
  (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
document.documentElement.dataset.theme = savedTheme();

const Shell = () => {
  const { signOut } = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [theme, setTheme] = useState(savedTheme);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  const next = theme === "dark" ? "light" : "dark";
  const flip = () => {
    document.documentElement.dataset.theme = next;
    store.set("theme", next);
    setTheme(next);
  };
  const leave = () => {
    logout().catch(() => {});
    signOut();
  };
  const navClass = ({ isActive }: { isActive: boolean }) => `nav ${isActive ? "on" : ""}`;
  const links = PAGES.map(([to, title, icon]) => (
    <NavLink key={to} to={to} className={navClass}><Icon name={icon} />{title}</NavLink>
  ));
  const logo = <span className="logo">p<b>=</b>mv</span>;
  const themeIcon = <Icon name={theme === "dark" ? "sun" : "moon"} />;

  return (
    <>
      <div className="mobilebar">{logo}<div>
        <button className="icon" onClick={flip} aria-label={`Switch to ${next} mode`}>{themeIcon}</button>
        <button className="icon" onClick={() => navigate("/account")} aria-label="Profile"><Icon name="user" /></button>
      </div></div>
      <div className="shell">
        <nav className="side" aria-label="Main">
          {logo}{links}<span className="gap" />
          <button className="nav" onClick={flip}>{themeIcon}{next === "dark" ? "Dark" : "Light"} mode</button>
          <NavLink to="/account" className={navClass}><Icon name="user" />Profile</NavLink>
          <button className="nav" onClick={leave}><Icon name="out" />Log out</button>
        </nav>
        <main className="fade" key={pathname}><Outlet /></main>
      </div>
      <nav className="bottom" aria-label="Main">{links}</nav>
    </>
  );
};

const App = () => {
  const { user } = useSession();
  return (
    <Routes>
      {user ? (
        <Route element={<MomentumProvider><Shell /></MomentumProvider>}>
          <Route path="/momentum" element={<MomentumPage />} />
          <Route path="/momentum/smallcase" element={<SmallcasePage />} />
          <Route path="/momentum/practice" element={<PracticePage />} />
          <Route path="/stock-balls" element={<StockBallsPage />} />
          <Route path="/csv-rebalance" element={<RebalancePage />} />
          <Route path="/broker-calls" element={<BrokerCallsPage />} />
          <Route path="/account" element={<AccountPage logOut={() => { logout().catch(() => {}); }} />} />
          <Route path="*" element={<Navigate to="/momentum" replace />} />
        </Route>
      ) : (
        <>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="*" element={<LoginPage />} />
        </>
      )}
    </Routes>
  );
};

createRoot(document.getElementById("root")!).render(
  <SessionProvider><BrowserRouter><App /></BrowserRouter></SessionProvider>
);
