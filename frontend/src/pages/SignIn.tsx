import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import SHA256 from "crypto-js/sha256";
import { register } from "../api";
import { niceDate } from "../format";
import { useSession } from "../session";
import { Line } from "../ui";
import chart from "../loginChart.json";

const Frame = ({ children }: { children: React.ReactNode }) => (
  <main className="login fade">
    <section className="pitch">
      <span className="logo" style={{ padding: 0 }}>p<b>=</b>mv</span>
      <h1>Own the strongest stocks in the Nifty 200.</h1>
      <div>
        <Line values={chart.values} w={600} h={210} color="accent" stretch pad={8} />
        <p className="caption">Value of the top 15 bought on {niceDate(chart.from)}, up to {niceDate(chart.to)}. Charges and tax not included.</p>
      </div>
    </section>
    <section className="form">{children}</section>
  </main>
);

const Field = ({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
  <label className="field"><span>{label}</span><input {...input} /></label>
);

/** Runs one submit at a time and shows what went wrong. */
const useSubmit = () => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
};

export const LoginPage = () => {
  const { signIn, signInTrial, message } = useSession();
  const { busy, error, run } = useSubmit();
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    run(() => signIn(String(form.get("username")).trim(), SHA256(String(form.get("password"))).toString()));
  };
  return (
    <Frame>
      <form onSubmit={submit}>
        <h1>Log in</h1>
        {message && !error && <p className="mute small" role="status">{message}</p>}
        <Field label="Username" name="username" autoComplete="username" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        {error && <p className="err solo" role="alert">{error}</p>}
        <button className="btn main" disabled={busy}>Log in</button>
        <button type="button" className="btn" disabled={busy} onClick={() => run(signInTrial)}>Continue as trial user</button>
        <p className="mute small">Trial is open to everyone. No account? <Link className="link" to="/register">Create one</Link></p>
      </form>
    </Frame>
  );
};

export const RegisterPage = () => {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const { busy, error, setError, run } = useSubmit();
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    if (text("password") !== text("again")) return setError("The two passwords do not match.");
    const username = text("username").trim();
    const hashedPassword = SHA256(text("password")).toString();
    run(async () => {
      await register({
        username, hashedPassword, fullName: text("fullName"), email: text("email"), phoneNumber: text("phoneNumber"),
      });
      await signIn(username, hashedPassword);
      navigate("/momentum");
    });
  };
  return (
    <Frame>
      <form onSubmit={submit}>
        <h1>Create an account</h1>
        <Field label="Username" name="username" autoComplete="username" required />
        <Field label="Full name" name="fullName" autoComplete="name" required />
        <div className="two">
          <Field label="Email (optional)" name="email" type="email" autoComplete="email" />
          <Field label="Phone (optional)" name="phoneNumber" type="tel" autoComplete="tel" />
        </div>
        <div className="two">
          <Field label="Password" name="password" type="password" autoComplete="new-password" required />
          <Field label="Confirm password" name="again" type="password" autoComplete="new-password" required />
        </div>
        {error && <p className="err solo" role="alert">{error}</p>}
        <button className="btn main" disabled={busy}>Create account</button>
        <p className="mute small">Already have an account? <Link className="link" to="/login">Log in</Link></p>
      </form>
    </Frame>
  );
};
