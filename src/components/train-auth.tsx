import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LogIn, ShieldCheck } from "lucide-react";

const TrainAuthContext = createContext<{ user: User | null; ready: boolean }>({
  user: null,
  ready: false,
});

export function TrainAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    let changed = false;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      changed = true;
      if (active) {
        setUser(session?.user ?? null);
        setReady(true);
      }
    });
    void supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active && !changed) {
          setUser(data.user);
          setReady(true);
        }
      })
      .catch(() => {
        if (active && !changed) {
          setUser(null);
          setReady(true);
        }
      });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);
  return <TrainAuthContext.Provider value={{ user, ready }}>{children}</TrainAuthContext.Provider>;
}

export function useTrainAuth() {
  return useContext(TrainAuthContext);
}

export function TrainSignIn({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user } = useTrainAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (user && open) onOpenChange(false);
  }, [user, open, onOpenChange]);
  async function signIn(provider: "google" | "lovable") {
    setBusy(true);
    setError("");
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: window.location.origin,
      });
      if (result.error) setError("Sign-in was not completed. Please try again.");
    } catch {
      setError("Unable to sign in right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Sign in to RailTrack</DialogTitle>
          <DialogDescription>Sign in to check live train status.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Button disabled={busy} onClick={() => void signIn("google")}>
            <LogIn />
            Continue with Google
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => void signIn("lovable")}>
            <ShieldCheck />
            Sign in with Lovable
          </Button>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
