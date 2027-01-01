import { useEffect, useState } from "react";
import { getScorecard, Scorecard } from "./api";

export const useScorecard = () => {
  const [state, setState] = useState<{ date: string; cards: Scorecard[] | null; error: string }>({ date: "", cards: null, error: "" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ date: "", cards: null, error: "" });
    getScorecard().then(
      ({ date, data }) => live && setState({ date, cards: data, error: "" }),
      (e) => live && setState({ date: "", cards: null, error: e.status === 400 ? "The scorecard has not been saved for the last three days." : e.message })
    );
    return () => { live = false; };
  }, [attempt]);
  return { ...state, retry: () => setAttempt((a) => a + 1) };
};
