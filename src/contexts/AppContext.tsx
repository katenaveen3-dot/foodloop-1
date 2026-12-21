import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, formatFirebaseAuthError, googleProvider, handleFirestoreError, OperationType, testConnection } from '../firebase';
import type {
  AppNotification,
  AppPage,
  Delivery,
  Donation,
  FoodRequest,
  PublicProfile,
  RescueDrive,
  Review,
  UserProfile,
} from '../types';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

interface AppContextValue {
  page: AppPage;
  setPage: (p: AppPage) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  authReady: boolean;
  user: User | null;
  isEmailVerified: boolean;
  profile: UserProfile | null;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  authModalOpen: boolean;
  setAuthModalOpen: (v: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<{ emailVerified: boolean }>;
  registerWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshUserVerification: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  donations: Donation[];
  donationsLoading: boolean;
  publicProfiles: PublicProfile[];
  rescueDrives: RescueDrive[];
  reviews: Review[];
  notifications: AppNotification[];
  unreadCount: number;
  donorRequests: FoodRequest[];
  receiverRequests: FoodRequest[];
  openVolunteerTasks: FoodRequest[];
  volunteerRequests: FoodRequest[];
  deliveries: Delivery[];
  userLocation: { lat: number; lng: number } | null;
  locationStatus: 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable';
  requestUserLocation: () => Promise<{ lat: number; lng: number } | null>;
  toast: ToastMessage | null;
  showToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  clearToast: () => void;
  selectedDonationId: string | null;
  setSelectedDonationId: (id: string | null) => void;
  activeTrackingRequestId: string | null;
  setActiveTrackingRequestId: (id: string | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [page, setPageState] = useState<AppPage>('home');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('foodloop-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [donations, setDonations] = useState<Donation[]>([]);
  const [donationsLoading, setDonationsLoading] = useState(true);
  const [publicProfiles, setPublicProfiles] = useState<PublicProfile[]>([]);
  const [rescueDrives, setRescueDrives] = useState<RescueDrive[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [donorRequests, setDonorRequests] = useState<FoodRequest[]>([]);
  const [receiverRequests, setReceiverRequests] = useState<FoodRequest[]>([]);
  const [openVolunteerTasks, setOpenVolunteerTasks] = useState<FoodRequest[]>([]);
  const [volunteerRequests, setVolunteerRequests] = useState<FoodRequest[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);

  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationStatus, setLocationStatus] = useState<'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable'>('idle');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [selectedDonationId, setSelectedDonationId] = useState<string | null>(null);
  const [activeTrackingRequestId, setActiveTrackingRequestId] = useState<string | null>(null);

  const setPage = useCallback((p: AppPage) => {
    setPageState(p);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('foodloop-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const showToast = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr && curr.id === id ? null : curr));
    }, 4500);
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  const reportFirestoreError = useCallback(
    (err: unknown, op: OperationType, path: string, notifyUser = false) => {
      try {
        handleFirestoreError(err, op, path);
      } catch {
        // Structured FirestoreErrorInfo already logged by handleFirestoreError
      }
      if (notifyUser) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('quota')) {
          showToast('Daily database quota reached. Please try again after midnight Pacific.', 'error');
        } else if (msg.toLowerCase().includes('offline')) {
          showToast('Unable to reach the database. Check your connection and try again.', 'error');
        } else if (msg.toLowerCase().includes('permission')) {
          showToast('Access denied for this action. Please sign in and verify your account.', 'error');
        }
      }
    },
    [showToast]
  );

  // Boot Firestore connection check + Auth listener
  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setIsEmailVerified(Boolean(nextUser?.emailVerified));
      if (nextUser) {
        if (!nextUser.emailVerified) {
          setProfile(null);
          setAuthModalOpen(true);
        } else {
          try {
            const snap = await getDoc(doc(db, 'users', nextUser.uid));
            if (snap.exists()) {
              setProfile(snap.data() as UserProfile);
              setAuthModalOpen(false);
            } else {
              setProfile(null);
              setAuthModalOpen(true);
            }
          } catch (err) {
            reportFirestoreError(err, OperationType.GET, `users/${nextUser.uid}`, true);
            setProfile(null);
          }
        }
      } else {
        setProfile(null);
        setNotifications([]);
        setDonorRequests([]);
        setReceiverRequests([]);
        setOpenVolunteerTasks([]);
        setVolunteerRequests([]);
        setDeliveries([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [reportFirestoreError]);

  // Public listeners: donations, publicProfiles, rescueDrives, reviews
  useEffect(() => {
    const qDonations = query(collection(db, 'donations'), limit(60));
    const unsubDonations = onSnapshot(
      qDonations,
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as Donation)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setDonations(items);
        setDonationsLoading(false);
      },
      (err) => {
        setDonationsLoading(false);
        reportFirestoreError(err, OperationType.LIST, 'donations', true);
      }
    );

    const qProfiles = query(collection(db, 'publicProfiles'), limit(40));
    const unsubProfiles = onSnapshot(
      qProfiles,
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as PublicProfile)
          .sort((a, b) => (b.mealsShared ?? 0) - (a.mealsShared ?? 0));
        setPublicProfiles(items);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'publicProfiles')
    );

    const qDrives = query(collection(db, 'rescueDrives'), limit(20));
    const unsubDrives = onSnapshot(
      qDrives,
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as RescueDrive)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setRescueDrives(items);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'rescueDrives')
    );

    const qReviews = query(collection(db, 'reviews'), limit(24));
    const unsubReviews = onSnapshot(
      qReviews,
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as Review)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setReviews(items);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'reviews')
    );

    return () => {
      unsubDonations();
      unsubProfiles();
      unsubDrives();
      unsubReviews();
    };
  }, [reportFirestoreError]);

  // Authenticated-only real-time listeners (strictly scoped queries matching firestore.rules)
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', uid), limit(30)),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as AppNotification)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setNotifications(items);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const unsubDonorReqs = onSnapshot(
      query(collection(db, 'requests'), where('donorId', '==', uid), limit(40)),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as FoodRequest)
          .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setDonorRequests(items);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'requests')
    );

    const unsubRecvReqs = onSnapshot(
      query(collection(db, 'requests'), where('receiverId', '==', uid), limit(40)),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as FoodRequest)
          .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setReceiverRequests(items);
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'requests')
    );

    const unsubOpenTasks = onSnapshot(
      query(
        collection(db, 'requests'),
        where('collectionMethod', '==', 'volunteer-delivery'),
        where('status', '==', 'Collection Method Selected'),
        limit(30)
      ),
      (snap) => {
        setOpenVolunteerTasks(snap.docs.map((d) => d.data() as FoodRequest));
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'requests')
    );

    const unsubVolReqs = onSnapshot(
      query(collection(db, 'requests'), where('volunteerId', '==', uid), limit(30)),
      (snap) => {
        setVolunteerRequests(snap.docs.map((d) => d.data() as FoodRequest));
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'requests')
    );

    // Separate participant-scoped delivery listeners merged cleanly
    let donorDels: Delivery[] = [];
    let recvDels: Delivery[] = [];
    let volDels: Delivery[] = [];
    const mergeDeliveries = () => {
      const seen = new Set<string>();
      const combined: Delivery[] = [];
      for (const item of [...volDels, ...recvDels, ...donorDels]) {
        if (!seen.has(item.requestId)) {
          seen.add(item.requestId);
          combined.push(item);
        }
      }
      setDeliveries(combined);
    };

    const unsubDelDonor = onSnapshot(
      query(collection(db, 'deliveries'), where('donorId', '==', uid), limit(20)),
      (s) => {
        donorDels = s.docs.map((d) => d.data() as Delivery);
        mergeDeliveries();
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'deliveries')
    );
    const unsubDelRecv = onSnapshot(
      query(collection(db, 'deliveries'), where('receiverId', '==', uid), limit(20)),
      (s) => {
        recvDels = s.docs.map((d) => d.data() as Delivery);
        mergeDeliveries();
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'deliveries')
    );
    const unsubDelVol = onSnapshot(
      query(collection(db, 'deliveries'), where('volunteerId', '==', uid), limit(20)),
      (s) => {
        volDels = s.docs.map((d) => d.data() as Delivery);
        mergeDeliveries();
      },
      (err) => reportFirestoreError(err, OperationType.LIST, 'deliveries')
    );

    return () => {
      unsubNotifs();
      unsubDonorReqs();
      unsubRecvReqs();
      unsubOpenTasks();
      unsubVolReqs();
      unsubDelDonor();
      unsubDelRecv();
      unsubDelVol();
    };
  }, [authReady, uid, reportFirestoreError]);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in successfully.', 'success');
    } catch (err: unknown) {
      const msg = formatFirebaseAuthError(err);
      showToast(msg, 'error');
      throw new Error(msg);
    }
  }, [showToast]);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<{ emailVerified: boolean }> => {
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const verified = Boolean(cred.user.emailVerified);
        setIsEmailVerified(verified);
        if (verified) {
          showToast('Signed in successfully.', 'success');
        } else {
          showToast('Please verify your email address before continuing.', 'info');
        }
        return { emailVerified: verified };
      } catch (err: unknown) {
        const msg = formatFirebaseAuthError(err);
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [showToast]
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string): Promise<void> => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const cleanName = displayName?.trim();
        if (cleanName) {
          try {
            await updateProfile(cred.user, { displayName: cleanName.slice(0, 120) });
          } catch {
            // Non-blocking: profile form still captures displayName
          }
        }
        try {
          await sendEmailVerification(cred.user);
        } catch (verifyErr) {
          console.warn('Initial verification email could not be sent:', verifyErr);
        }
        setIsEmailVerified(false);
        showToast('Account created! Check your email inbox to verify your address.', 'success');
      } catch (err: unknown) {
        const msg = formatFirebaseAuthError(err);
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [showToast]
  );

  const sendPasswordReset = useCallback(
    async (email: string): Promise<void> => {
      try {
        await sendPasswordResetEmail(auth, email.trim());
        showToast('Password reset link sent! Check your inbox and spam folder.', 'success');
      } catch (err: unknown) {
        const msg = formatFirebaseAuthError(err);
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [showToast]
  );

  const resendVerificationEmail = useCallback(async (): Promise<void> => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      showToast('Verification email sent. Check your inbox and spam folder.', 'success');
    } catch (err: unknown) {
      const msg = formatFirebaseAuthError(err);
      showToast(msg, 'error');
      throw new Error(msg);
    }
  }, [showToast]);

  const refreshUserVerification = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const verified = Boolean(auth.currentUser.emailVerified);
      setIsEmailVerified(verified);
      setUser(auth.currentUser);
      if (verified) {
        const snap = await getDoc(doc(db, 'users', auth.currentUser.uid));
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
          setAuthModalOpen(false);
        }
        showToast('Email verified! You can now access all FoodLoop features.', 'success');
      } else {
        showToast('Your email is not verified yet. Please click the link in your inbox.', 'info');
      }
      return verified;
    } catch (err: unknown) {
      showToast(formatFirebaseAuthError(err), 'error');
      return false;
    }
  }, [showToast]);

  const signOutUser = useCallback(async () => {
    try {
      await firebaseSignOut(auth);
      setIsEmailVerified(false);
      showToast('Signed out.', 'info');
    } catch (err: unknown) {
      console.error(err);
    }
  }, [showToast]);

  const requestUserLocation = useCallback((): Promise<{ lat: number; lng: number } | null> => {
    return new Promise((resolve) => {
      if (!('geolocation' in navigator)) {
        setLocationStatus('unavailable');
        showToast('Geolocation is not supported in this browser. Please select or enter your location on the map.', 'error');
        resolve(null);
        return;
      }
      setLocationStatus('requesting');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setUserLocation(coords);
          setLocationStatus('granted');
          resolve(coords);
        },
        (error) => {
          if (error.code === error.PERMISSION_DENIED) {
            setLocationStatus('denied');
            showToast('Location permission denied. Enable it in browser settings or click the map to choose manually.', 'error');
          } else if (error.code === error.TIMEOUT) {
            setLocationStatus('unavailable');
            showToast('Location request timed out. Please retry or select your location on the map.', 'error');
          } else {
            setLocationStatus('unavailable');
            showToast('GPS is disabled or location is unavailable. Select your location directly on the map.', 'error');
          }
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  }, [showToast]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const value = useMemo(
    () => ({
      page,
      setPage,
      theme,
      toggleTheme,
      authReady,
      user,
      isEmailVerified,
      profile,
      setProfile,
      authModalOpen,
      setAuthModalOpen,
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      refreshUserVerification,
      signOutUser,
      donations,
      donationsLoading,
      publicProfiles,
      rescueDrives,
      reviews,
      notifications,
      unreadCount,
      donorRequests,
      receiverRequests,
      openVolunteerTasks,
      volunteerRequests,
      deliveries,
      userLocation,
      locationStatus,
      requestUserLocation,
      toast,
      showToast,
      clearToast,
      selectedDonationId,
      setSelectedDonationId,
      activeTrackingRequestId,
      setActiveTrackingRequestId,
    }),
    [
      page,
      setPage,
      theme,
      toggleTheme,
      authReady,
      user,
      isEmailVerified,
      profile,
      authModalOpen,
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      refreshUserVerification,
      signOutUser,
      donations,
      donationsLoading,
      publicProfiles,
      rescueDrives,
      reviews,
      notifications,
      unreadCount,
      donorRequests,
      receiverRequests,
      openVolunteerTasks,
      volunteerRequests,
      deliveries,
      userLocation,
      locationStatus,
      requestUserLocation,
      toast,
      showToast,
      clearToast,
      selectedDonationId,
      activeTrackingRequestId,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
