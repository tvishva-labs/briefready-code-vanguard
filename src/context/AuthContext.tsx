import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth, googleProvider, mapAuthError } from "../services/firebase.ts";
import { setApiAuthProvider } from "../services/projectsApi.ts";

const GUEST_MODE_STORAGE_KEY = "briefready_guest_mode";

export type AuthMode = "loading" | "login" | "guest" | "user";

interface AuthContextValue {
  mode: AuthMode;
  user: User | null;
  isGuest: boolean;
  isSignedIn: boolean;
  authReady: boolean;
  enterGuestMode: () => void;
  leaveGuestMode: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  createAccountWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  registerBoundaryListener: (cb: (transition: { prev: string; next: string }) => void) => () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readGuestFlag(): boolean {
  try {
    return window.sessionStorage.getItem(GUEST_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeGuestFlag(enabled: boolean): void {
  try {
    if (enabled) {
      window.sessionStorage.setItem(GUEST_MODE_STORAGE_KEY, "1");
    } else {
      window.sessionStorage.removeItem(GUEST_MODE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const boundaryListenersRef = useRef<Set<(transition: { prev: string; next: string }) => void>>(new Set());
  const prevIdentityRef = useRef<string>("init");

  const notifyBoundary = useCallback((transition: { prev: string; next: string }) => {
    boundaryListenersRef.current.forEach((fn) => {
      try {
        fn(transition);
      } catch {
        // ignore listener errors
      }
    });
  }, []);

  const registerBoundaryListener = useCallback(
    (cb: (transition: { prev: string; next: string }) => void) => {
      boundaryListenersRef.current.add(cb);
      return () => {
        boundaryListenersRef.current.delete(cb);
      };
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (nextUser) {
        writeGuestFlag(false);
        setUser(nextUser);
        setIsGuest(false);
        setApiAuthProvider({
          mode: "user",
          getIdToken: () => nextUser.getIdToken(),
        });
      } else {
        const guestRestored = readGuestFlag();
        setUser(null);
        setIsGuest(guestRestored);
        setApiAuthProvider({
          mode: guestRestored ? "guest" : "none",
          getIdToken: async () => null,
        });
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const mode: AuthMode = !authReady
    ? "loading"
    : user
      ? "user"
      : isGuest
        ? "guest"
        : "login";

  // Clear in-memory project state and analysis cache whenever identity changes.
  useEffect(() => {
    if (!authReady) return;
    const identityKey = user ? `user:${user.uid}` : isGuest ? "guest" : "none";
    if (prevIdentityRef.current !== "init" && prevIdentityRef.current !== identityKey) {
      notifyBoundary({ prev: prevIdentityRef.current, next: identityKey });
    }
    prevIdentityRef.current = identityKey;
  }, [authReady, user, isGuest, notifyBoundary]);

  const enterGuestMode = useCallback(() => {
    writeGuestFlag(true);
    setApiAuthProvider({
      mode: "guest",
      getIdToken: async () => null,
    });
    setIsGuest(true);
  }, []);

  const leaveGuestMode = useCallback(() => {
    writeGuestFlag(false);
    setApiAuthProvider({
      mode: "none",
      getIdToken: async () => null,
    });
    setIsGuest(false);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }, []);

  const createAccountWithEmail = useCallback(async (email: string, password: string) => {
    try {
      await createUserWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }, []);

  const signOutUser = useCallback(async () => {
    writeGuestFlag(false);
    setApiAuthProvider({
      mode: "none",
      getIdToken: async () => null,
    });
    setIsGuest(false);
    await signOut(auth);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      mode,
      user,
      isGuest,
      isSignedIn: Boolean(user),
      authReady,
      enterGuestMode,
      leaveGuestMode,
      signInWithEmail,
      createAccountWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      signOutUser,
      registerBoundaryListener,
    }),
    [
      mode,
      user,
      isGuest,
      authReady,
      enterGuestMode,
      leaveGuestMode,
      signInWithEmail,
      createAccountWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      signOutUser,
      registerBoundaryListener,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>.");
  }
  return ctx;
}
