import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getProfile, saveProfile, User } from "../api";
import { useSession } from "../session";
import { Failed, Icon, Loading } from "../ui";

export const AccountPage = ({ logOut }: { logOut: () => void }) => {
  const { update, signOut, user } = useSession();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState({ text: "", tone: "up" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setError("");
    getProfile().then((p) => live && setProfile(p ?? {}), (e) => live && setError(e.message));
    return () => { live = false; };
  }, [attempt]);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const next: User = {
      fullName: String(form.get("fullName")),
      email: String(form.get("email")),
      phoneNumber: String(form.get("phoneNumber")),
      num_stocks: Number(form.get("num_stocks")),
      investment: Number(form.get("investment")),
    };
    setStatus({ text: "Saving…", tone: "mute" });
    try {
      await saveProfile(next);
      update(next);
      setStatus({ text: "Saved", tone: "up" });
    } catch (err) {
      setStatus({ text: (err as Error).message, tone: "down" });
    }
  };

  return (
    <>
      <div className="head">
        <div><h1>Profile</h1><p>Your details and default portfolio settings</p></div>
        <button className="btn" onClick={() => { logOut(); signOut(); }}><Icon name="out" />Log out</button>
      </div>
      {error ? <Failed error={error} retry={() => setAttempt((a) => a + 1)} /> : !profile ? <Loading what="your profile" /> : (
        <form className="panel settings" onSubmit={save} onChange={() => setStatus({ text: "", tone: "up" })}>
          {user?.trial && <p className="mute small">The trial account is shared, so it can't be changed. Create an account to save your own settings.</p>}
          <fieldset disabled={user?.trial}>
          <label className="field"><span>Full name</span><input name="fullName" defaultValue={profile.fullName} autoComplete="name" required /></label>
          <div className="two">
            <label className="field"><span>Email</span><input name="email" type="email" defaultValue={profile.email} autoComplete="email" /></label>
            <label className="field"><span>Phone</span><input name="phoneNumber" type="tel" defaultValue={profile.phoneNumber} autoComplete="tel" /></label>
          </div>
          <div className="two">
            <label className="field"><span>Number of stocks</span><input name="num_stocks" type="number" min="1" max="50" defaultValue={profile.num_stocks ?? 15} required /></label>
            <label className="field"><span>Amount to invest (₹)</span><input name="investment" type="number" min="10000" defaultValue={profile.investment ?? 500000} required /></label>
          </div>
          </fieldset>
          {user?.trial
            ? <div><button type="button" className="btn main" onClick={() => { logOut(); signOut(); navigate("/register"); }}>Create an account</button></div>
            : <div className="ticks"><button className="btn main">Save changes</button><span className={status.tone} role="status">{status.text}</span></div>}
        </form>
      )}
    </>
  );
};
