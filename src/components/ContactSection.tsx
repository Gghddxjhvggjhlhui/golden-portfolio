import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useFirebase } from '../contexts/FirebaseContext';
import { PROFILE } from '../data/portfolioData';
import { db, handleFirestoreError, OperationType } from '../firebase';

interface FormValues {
  name: string;
  email: string;
  subject: string;
  message: string;
}

interface InquiryRecord extends FormValues {
  id: string;
  senderUid: string;
  status: 'submitted' | 'reviewed';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

type FormErrors = Partial<Record<keyof FormValues, string>>;
type TouchedFields = Partial<Record<keyof FormValues, boolean>>;

const INITIAL_VALUES: FormValues = {
  name: '',
  email: '',
  subject: '',
  message: '',
};

const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 100;
const EMAIL_MIN_LENGTH = 5;
const EMAIL_MAX_LENGTH = 254;
const SUBJECT_MIN_LENGTH = 3;
const SUBJECT_MAX_LENGTH = 150;
const MESSAGE_MIN_LENGTH = 15;
const MESSAGE_MAX_LENGTH = 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateField(field: keyof FormValues, value: string): string | undefined {
  const trimmed = value.trim();
  switch (field) {
    case 'name':
      if (!trimmed) return 'Please enter your full name.';
      if (trimmed.length < NAME_MIN_LENGTH) {
        return `Name must be at least ${NAME_MIN_LENGTH} characters.`;
      }
      if (trimmed.length > NAME_MAX_LENGTH) {
        return `Name must be ${NAME_MAX_LENGTH} characters or fewer.`;
      }
      return undefined;
    case 'email':
      if (!trimmed) return 'Please enter your email address.';
      if (trimmed.length < EMAIL_MIN_LENGTH || trimmed.length > EMAIL_MAX_LENGTH) {
        return `Email must be between ${EMAIL_MIN_LENGTH} and ${EMAIL_MAX_LENGTH} characters.`;
      }
      if (!EMAIL_PATTERN.test(trimmed)) return 'Please enter a valid email address.';
      return undefined;
    case 'subject':
      if (!trimmed) return 'Please enter a subject for your inquiry.';
      if (trimmed.length < SUBJECT_MIN_LENGTH) {
        return `Subject must be at least ${SUBJECT_MIN_LENGTH} characters.`;
      }
      if (trimmed.length > SUBJECT_MAX_LENGTH) {
        return `Subject must be ${SUBJECT_MAX_LENGTH} characters or fewer.`;
      }
      return undefined;
    case 'message':
      if (!trimmed) return 'Please write a message.';
      if (trimmed.length < MESSAGE_MIN_LENGTH) {
        return `Message should be at least ${MESSAGE_MIN_LENGTH} characters.`;
      }
      if (trimmed.length > MESSAGE_MAX_LENGTH) {
        return `Message must be ${MESSAGE_MAX_LENGTH} characters or fewer.`;
      }
      return undefined;
  }
}

function validateAll(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  (Object.keys(values) as (keyof FormValues)[]).forEach((key) => {
    const error = validateField(key, values[key]);
    if (error) errors[key] = error;
  });
  return errors;
}

function formatTimestamp(ts?: Timestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Syncing...';
  return ts.toDate().toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function ContactSection() {
  const {
    user,
    authReady,
    isSigningIn,
    authError,
    signInWithGoogle,
    signOutUser,
    clearAuthError,
  } = useFirebase();

  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [touched, setTouched] = useState<TouchedFields>({});
  const [errors, setErrors] = useState<FormErrors>({});
  const [submittedData, setSubmittedData] = useState<FormValues | null>(null);
  const [savedToFirestore, setSavedToFirestore] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [syncLoading, setSyncLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ subject: string; message: string }>({
    subject: '',
    message: '',
  });
  const [editError, setEditError] = useState<string | null>(null);
  const [roundTripStatus, setRoundTripStatus] = useState<{
    state: 'idle' | 'running' | 'passed' | 'error';
    detail?: string;
  }>({ state: 'idle' });
  const [emailNotification, setEmailNotification] = useState<{
    state: 'sent' | 'skipped' | 'error';
    message: string;
  } | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const isPortfolioOwner =
    Boolean(user?.emailVerified) && user?.email === PROFILE.email;

  // Pre-fill blank name/email when user signs in
  useEffect(() => {
    if (!user) return;
    setValues((prev) => ({
      ...prev,
      name: prev.name || (user.displayName ? user.displayName.slice(0, NAME_MAX_LENGTH) : ''),
      email: prev.email || (user.email ? user.email.slice(0, EMAIL_MAX_LENGTH) : ''),
    }));
  }, [user]);

  // Real-time Firestore listener (only attached when auth is ready and user is authenticated)
  useEffect(() => {
    if (!authReady || !user) {
      setInquiries([]);
      setSyncLoading(false);
      return;
    }

    setSyncLoading(true);
    const collectionPath = 'inquiries';
    const inquiriesRef = collection(db, collectionPath);
    const inquiriesQuery = isPortfolioOwner
      ? query(inquiriesRef)
      : query(inquiriesRef, where('senderUid', '==', user.uid));

    const unsubscribe = onSnapshot(
      inquiriesQuery,
      (snapshot) => {
        const rows: InquiryRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            senderUid: String(data.senderUid || ''),
            name: String(data.name || ''),
            email: String(data.email || ''),
            subject: String(data.subject || ''),
            message: String(data.message || ''),
            status: data.status === 'reviewed' ? 'reviewed' : 'submitted',
            createdAt: (data.createdAt as Timestamp | undefined) ?? null,
            updatedAt: (data.updatedAt as Timestamp | undefined) ?? null,
          };
        });

        rows.sort((a, b) => {
          const aTime = a.createdAt?.toMillis?.() ?? Date.now();
          const bTime = b.createdAt?.toMillis?.() ?? Date.now();
          return bTime - aTime;
        });

        setInquiries(rows);
        setSyncLoading(false);
      },
      (error) => {
        setSyncLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, collectionPath);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, user, isPortfolioOwner]);

  const handleChange = (field: keyof FormValues, value: string) => {
    const nextValues = { ...values, [field]: value };
    setValues(nextValues);
    if (touched[field]) {
      setErrors((prev) => ({
        ...prev,
        [field]: validateField(field, value),
      }));
    }
  };

  const handleBlur = (field: keyof FormValues) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({
      ...prev,
      [field]: validateField(field, values[field]),
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErrors = validateAll(values);
    setTouched({ name: true, email: true, subject: true, message: true });
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) return;

    const sanitized: FormValues = {
      name: values.name.trim().slice(0, NAME_MAX_LENGTH),
      email: values.email.trim().slice(0, EMAIL_MAX_LENGTH),
      subject: values.subject.trim().slice(0, SUBJECT_MAX_LENGTH),
      message: values.message.trim().slice(0, MESSAGE_MAX_LENGTH),
    };

    if (user && user.emailVerified) {
      setIsSubmitting(true);
      setEmailNotification(null);
      const collectionPath = 'inquiries';
      try {
        const createdRef = await addDoc(collection(db, collectionPath), {
          senderUid: user.uid,
          name: sanitized.name,
          email: sanitized.email,
          subject: sanitized.subject,
          message: sanitized.message,
          status: 'submitted',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSavedToFirestore(true);
        setSubmittedData(sanitized);

        try {
          const idToken = await user.getIdToken();
          const notifyResponse = await fetch('/api/inquiries/notify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              inquiryId: createdRef.id,
              name: sanitized.name,
              email: sanitized.email,
              subject: sanitized.subject,
              message: sanitized.message,
            }),
          });
          const notifyContentType = notifyResponse.headers.get('content-type') || '';
          if (
            notifyResponse.status === 404 ||
            !notifyContentType.includes('application/json')
          ) {
            setEmailNotification({
              state: 'skipped',
              message:
                'Inquiry saved in Firestore. Automatic Gmail notifications require the Express backend server and are unavailable on static hosting (such as GitHub Pages).',
            });
          } else {
            const notifyResult = (await notifyResponse.json()) as {
              delivered?: boolean;
              skipped?: boolean;
              reason?: string;
              error?: string;
              result?: { recipientEmail?: string };
            };

            if (notifyResponse.ok && notifyResult.delivered) {
              setEmailNotification({
                state: 'sent',
                message: `Gmail alert delivered to ${
                  notifyResult.result?.recipientEmail || PROFILE.email
                }.`,
              });
            } else if (notifyResponse.ok && notifyResult.skipped) {
              setEmailNotification({
                state: 'skipped',
                message:
                  notifyResult.reason ||
                  'Saved in Firestore. Admin email notifications are not configured yet.',
              });
            } else {
              setEmailNotification({
                state: 'error',
                message:
                  notifyResult.error ||
                  'Inquiry saved in Firestore, but Gmail notification delivery failed.',
              });
            }
          }
        } catch {
          setEmailNotification({
            state: 'error',
            message:
              'Inquiry saved in Firestore, but unable to reach backend email notification service.',
          });
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.CREATE, collectionPath);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      } finally {
        setIsSubmitting(false);
      }
    } else {
      setSavedToFirestore(false);
      setEmailNotification(null);
      setSubmittedData(sanitized);
    }
  };

  const handleReset = () => {
    setValues({
      name: user?.displayName ? user.displayName.slice(0, NAME_MAX_LENGTH) : '',
      email: user?.email ? user.email.slice(0, EMAIL_MAX_LENGTH) : '',
      subject: '',
      message: '',
    });
    setTouched({});
    setErrors({});
    setSubmittedData(null);
    setSavedToFirestore(false);
    setEmailNotification(null);
    setCopiedMessage(false);
  };

  const startEditing = (item: InquiryRecord) => {
    setEditingId(item.id);
    setEditDraft({ subject: item.subject, message: item.message });
    setEditError(null);
  };

  const handleSaveEdit = async (item: InquiryRecord) => {
    const trimmedSubject = editDraft.subject.trim();
    const trimmedMessage = editDraft.message.trim();

    if (trimmedSubject.length < SUBJECT_MIN_LENGTH || trimmedSubject.length > SUBJECT_MAX_LENGTH) {
      setEditError(`Subject must be ${SUBJECT_MIN_LENGTH}–${SUBJECT_MAX_LENGTH} characters.`);
      return;
    }
    if (trimmedMessage.length < MESSAGE_MIN_LENGTH || trimmedMessage.length > MESSAGE_MAX_LENGTH) {
      setEditError(`Message must be ${MESSAGE_MIN_LENGTH}–${MESSAGE_MAX_LENGTH} characters.`);
      return;
    }

    const docPath = `inquiries/${item.id}`;
    try {
      await updateDoc(doc(db, 'inquiries', item.id), {
        name: item.name.slice(0, NAME_MAX_LENGTH),
        subject: trimmedSubject,
        message: trimmedMessage,
        updatedAt: serverTimestamp(),
      });
      setEditingId(null);
      setEditError(null);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  };

  const handleMarkReviewed = async (item: InquiryRecord) => {
    const docPath = `inquiries/${item.id}`;
    try {
      await updateDoc(doc(db, 'inquiries', item.id), {
        status: 'reviewed',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  };

  const handleDeleteInquiry = async (id: string) => {
    const docPath = `inquiries/${id}`;
    try {
      await deleteDoc(doc(db, 'inquiries', id));
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, docPath);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  };

  const handleVerifyReadWrite = async () => {
    if (!user || !user.emailVerified) return;
    setRoundTripStatus({ state: 'running' });
    const startedAt = performance.now();
    const collectionPath = 'inquiries';
    let createdDocId: string | null = null;

    try {
      const createdRef = await addDoc(collection(db, collectionPath), {
        senderUid: user.uid,
        name: (user.displayName || 'Golden Portfolio Visitor').trim().slice(0, NAME_MAX_LENGTH),
        email: (user.email || PROFILE.email).trim().slice(0, EMAIL_MAX_LENGTH),
        subject: 'Firestore Read/Write Verification',
        message:
          'Automated read and write verification test record executed for Firestore connectivity.',
        status: 'submitted',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdDocId = createdRef.id;

      const serverSnap = await getDocFromServer(doc(db, collectionPath, createdRef.id));
      if (!serverSnap.exists()) {
        throw new Error('Server read did not return the written verification document.');
      }

      await deleteDoc(doc(db, collectionPath, createdRef.id));
      const elapsed = Math.round(performance.now() - startedAt);
      setRoundTripStatus({
        state: 'passed',
        detail: `Write, server read, and cleanup verified in ${elapsed} ms.`,
      });
    } catch (error) {
      if (createdDocId) {
        try {
          await deleteDoc(doc(db, collectionPath, createdDocId));
        } catch {
          // Ignore cleanup errors during error reporting
        }
      }
      setRoundTripStatus({
        state: 'error',
        detail: error instanceof Error ? error.message : 'Verification failed.',
      });
    }
  };

  const handleCopyDirectEmail = async () => {
    try {
      await navigator.clipboard.writeText(PROFILE.email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      setCopiedEmail(false);
    }
  };

  const handleCopyFormattedInquiry = async () => {
    if (!submittedData) return;
    const formatted = `Name: ${submittedData.name}\nEmail: ${submittedData.email}\nSubject: ${submittedData.subject}\n\n${submittedData.message}`;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2500);
    } catch {
      setCopiedMessage(false);
    }
  };

  const mailtoHref = submittedData
    ? `mailto:${PROFILE.email}?subject=${encodeURIComponent(
        submittedData.subject
      )}&body=${encodeURIComponent(
        `Hi Golden,\n\n${submittedData.message}\n\nFrom: ${submittedData.name} (${submittedData.email})`
      )}`
    : `mailto:${PROFILE.email}`;

  return (
    <section id="contact" className="py-16 sm:py-24">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left Column: Direct Details & Context */}
          <div className="lg:col-span-5 space-y-6">
            <div>
              <p className="text-sm font-medium text-[#2563EB] mb-2">05 · Contact</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B0F17] text-balance">
                Let’s collaborate on a story or production.
              </h2>
            </div>

            <p className="text-base text-slate-600 leading-relaxed max-w-[48ch]">
              Open to anchoring opportunities, podcast guesting or production, short film projects, reel storytelling, and digital journalism assignments.
            </p>

            <div className="border-t border-slate-200 pt-6 space-y-5">
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">
                  Direct Email
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={`mailto:${PROFILE.email}`}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#0B0F17] hover:text-[#2563EB] transition-colors"
                  >
                    <Mail className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                    <span>{PROFILE.email}</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyDirectEmail}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedEmail ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                <div>
                  <p className="text-xs font-medium text-slate-500 mb-1">Based In</p>
                  <p className="text-sm font-semibold text-[#0B0F17]">
                    {PROFILE.location}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500 mb-1">Discipline</p>
                  <p className="text-sm font-semibold text-[#0B0F17]">
                    Media &amp; Journalism
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Auth + Validated Contact Form + Live Synced Inquiries */}
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
              {/* Google Authentication Bar */}
              <div className="pb-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-0.5">
                  {user ? (
                    <>
                      <p className="text-xs font-medium text-slate-500">
                        Signed in for real-time sync
                      </p>
                      <p className="text-sm font-semibold text-[#0B0F17]">
                        {user.displayName || 'Authenticated User'} · {user.email}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-[#0B0F17]">
                        Save &amp; track inquiries in real time
                      </p>
                      <p className="text-xs text-slate-500">
                        Sign in with Google to save inquiries to Firestore, or send directly via email.
                      </p>
                    </>
                  )}
                </div>

                {authReady && (
                  user ? (
                    <button
                      type="button"
                      onClick={() => void signOutUser()}
                      className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#0B0F17] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                    >
                      <LogOut className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void signInWithGoogle()}
                      disabled={isSigningIn}
                      className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-[#2563EB] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                    >
                      <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isSigningIn ? 'Signing In...' : 'Sign in with Google'}</span>
                    </button>
                  )
                )}
              </div>

              {authError && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{authError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={clearAuthError}
                    className="font-semibold underline shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {submittedData ? (
                <div className="space-y-6" role="status" aria-live="polite">
                  <div className="flex items-start gap-3">
                    <CheckCircle2
                      className="w-6 h-6 text-emerald-600 mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <div>
                      <h3 className="font-display text-xl font-bold text-[#0B0F17]">
                        {savedToFirestore
                          ? 'Inquiry Saved & Synced'
                          : 'Message Ready to Send'}
                      </h3>
                      <p className="text-sm text-slate-600 mt-1">
                        {savedToFirestore
                          ? 'Your inquiry is saved in Firestore and synced in real time below. You can also open it in your email app or copy it.'
                          : 'Your inquiry details are validated below. Send directly through your email application or copy the formatted message.'}
                      </p>
                    </div>
                  </div>

                  {emailNotification && (
                    <div
                      className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                        emailNotification.state === 'sent'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : emailNotification.state === 'error'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-[#F7F8FA] text-slate-600'
                      }`}
                    >
                      <Mail className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{emailNotification.message}</span>
                    </div>
                  )}

                  <div className="rounded-xl bg-[#F7F8FA] border border-slate-200 p-4 sm:p-5 space-y-3 text-sm">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <span className="text-xs text-slate-500 block">Name</span>
                        <span className="font-semibold text-[#0B0F17]">
                          {submittedData.name}
                        </span>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500 block">Email</span>
                        <span className="font-semibold text-[#0B0F17]">
                          {submittedData.email}
                        </span>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-200">
                      <span className="text-xs text-slate-500 block">Subject</span>
                      <span className="font-semibold text-[#0B0F17]">
                        {submittedData.subject}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200">
                      <span className="text-xs text-slate-500 block mb-1">
                        Message
                      </span>
                      <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                        {submittedData.message}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={mailtoHref}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0B0F17] text-white text-sm font-semibold hover:bg-[#2563EB] transition-colors whitespace-nowrap"
                    >
                      <Mail className="w-4 h-4" aria-hidden="true" />
                      <span>Open in Email App</span>
                    </a>

                    <button
                      type="button"
                      onClick={handleCopyFormattedInquiry}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-[#0B0F17] hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <Copy className="w-4 h-4 text-slate-500" aria-hidden="true" />
                      <span>{copiedMessage ? 'Copied Message' : 'Copy Message'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2.5 text-sm font-medium text-slate-600 hover:text-[#0B0F17] transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      <span>Send Another</span>
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {/* Name Field */}
                    <div>
                      <label
                        htmlFor="contact-name"
                        className="block text-sm font-semibold text-[#0B0F17] mb-1.5"
                      >
                        Name
                      </label>
                      <input
                        id="contact-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        maxLength={NAME_MAX_LENGTH}
                        value={values.name}
                        onChange={(e) => handleChange('name', e.target.value)}
                        onBlur={() => handleBlur('name')}
                        aria-invalid={Boolean(errors.name)}
                        aria-describedby={errors.name ? 'contact-name-error' : undefined}
                        placeholder="Your full name"
                        className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border bg-[#F7F8FA] text-sm text-[#0B0F17] placeholder:text-slate-400 transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 ${
                          errors.name
                            ? 'border-rose-500 focus:border-rose-600'
                            : 'border-slate-200 focus:border-[#2563EB]'
                        }`}
                      />
                      {errors.name && (
                        <p
                          id="contact-name-error"
                          className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600"
                        >
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{errors.name}</span>
                        </p>
                      )}
                    </div>

                    {/* Email Field */}
                    <div>
                      <label
                        htmlFor="contact-email"
                        className="block text-sm font-semibold text-[#0B0F17] mb-1.5"
                      >
                        Email
                      </label>
                      <input
                        id="contact-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        maxLength={EMAIL_MAX_LENGTH}
                        value={values.email}
                        onChange={(e) => handleChange('email', e.target.value)}
                        onBlur={() => handleBlur('email')}
                        aria-invalid={Boolean(errors.email)}
                        aria-describedby={errors.email ? 'contact-email-error' : undefined}
                        placeholder="you@example.com"
                        className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border bg-[#F7F8FA] text-sm text-[#0B0F17] placeholder:text-slate-400 transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 ${
                          errors.email
                            ? 'border-rose-500 focus:border-rose-600'
                            : 'border-slate-200 focus:border-[#2563EB]'
                        }`}
                      />
                      {errors.email && (
                        <p
                          id="contact-email-error"
                          className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600"
                        >
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{errors.email}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Subject Field */}
                  <div>
                    <label
                      htmlFor="contact-subject"
                      className="block text-sm font-semibold text-[#0B0F17] mb-1.5"
                    >
                      Subject
                    </label>
                    <input
                      id="contact-subject"
                      name="subject"
                      type="text"
                      maxLength={SUBJECT_MAX_LENGTH}
                      value={values.subject}
                      onChange={(e) => handleChange('subject', e.target.value)}
                      onBlur={() => handleBlur('subject')}
                      aria-invalid={Boolean(errors.subject)}
                      aria-describedby={errors.subject ? 'contact-subject-error' : undefined}
                      placeholder="Anchoring inquiry, podcast collaboration, short film project..."
                      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border bg-[#F7F8FA] text-sm text-[#0B0F17] placeholder:text-slate-400 transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 ${
                        errors.subject
                          ? 'border-rose-500 focus:border-rose-600'
                          : 'border-slate-200 focus:border-[#2563EB]'
                      }`}
                    />
                    {errors.subject && (
                      <p
                        id="contact-subject-error"
                        className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600"
                      >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{errors.subject}</span>
                      </p>
                    )}
                  </div>

                  {/* Message Field */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="contact-message"
                        className="block text-sm font-semibold text-[#0B0F17]"
                      >
                        Message
                      </label>
                      <span
                        className={`text-xs tabular-nums ${
                          values.message.length > MESSAGE_MAX_LENGTH
                            ? 'text-rose-600 font-semibold'
                            : 'text-slate-500'
                        }`}
                      >
                        {values.message.length}/{MESSAGE_MAX_LENGTH}
                      </span>
                    </div>
                    <textarea
                      id="contact-message"
                      name="message"
                      rows={5}
                      maxLength={MESSAGE_MAX_LENGTH}
                      value={values.message}
                      onChange={(e) => handleChange('message', e.target.value)}
                      onBlur={() => handleBlur('message')}
                      aria-invalid={Boolean(errors.message)}
                      aria-describedby={errors.message ? 'contact-message-error' : undefined}
                      placeholder="Share details about your project, timeline, or how we can work together..."
                      className={`w-full px-3.5 py-3 rounded-lg border bg-[#F7F8FA] text-sm text-[#0B0F17] placeholder:text-slate-400 transition-colors resize-y focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 ${
                        errors.message
                          ? 'border-rose-500 focus:border-rose-600'
                          : 'border-slate-200 focus:border-[#2563EB]'
                      }`}
                    />
                    {errors.message && (
                      <p
                        id="contact-message-error"
                        className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600"
                      >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{errors.message}</span>
                      </p>
                    )}
                  </div>

                  <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <p className="text-xs text-slate-500">
                      {user
                        ? 'Submitting saves directly to your synced inquiries.'
                        : 'All fields are validated before sending.'}
                    </p>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 rounded-lg bg-[#0B0F17] text-white text-sm font-semibold hover:bg-[#2563EB] disabled:opacity-60 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                    >
                      <span>{isSubmitting ? 'Saving...' : 'Send Message'}</span>
                      <Send className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Real-Time Synced Inquiries Panel (Authenticated Users Only) */}
            {user && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#0B0F17]">
                      {isPortfolioOwner ? 'Synced Portfolio Inquiries' : 'Your Synced Inquiries'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Real-time Firestore updates for your account
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleVerifyReadWrite()}
                    disabled={roundTripStatus.state === 'running'}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg border border-slate-200 bg-[#F7F8FA] text-xs font-semibold text-[#0B0F17] hover:bg-slate-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#2563EB] ${
                        roundTripStatus.state === 'running' ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      {roundTripStatus.state === 'running'
                        ? 'Verifying...'
                        : 'Test Read & Write'}
                    </span>
                  </button>
                </div>

                {roundTripStatus.state !== 'idle' && roundTripStatus.detail && (
                  <div
                    role="status"
                    className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                      roundTripStatus.state === 'passed'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : roundTripStatus.state === 'error'
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {roundTripStatus.state === 'passed' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{roundTripStatus.detail}</span>
                  </div>
                )}

                {syncLoading ? (
                  <p className="text-sm text-slate-500 py-4">Loading synced inquiries...</p>
                ) : inquiries.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4 border-t border-slate-100">
                    No inquiries saved yet. Submit the form above to create your first synced record.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 border-t border-slate-200">
                    {inquiries.map((item) => {
                      const isEditing = editingId === item.id;
                      const canEdit =
                        item.senderUid === user.uid && item.status === 'submitted';

                      return (
                        <div key={item.id} className="py-4 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-semibold ${
                                  item.status === 'reviewed'
                                    ? 'text-emerald-700'
                                    : 'text-[#2563EB]'
                                }`}
                              >
                                {item.status === 'reviewed' ? 'Reviewed' : 'Submitted'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatTimestamp(item.createdAt)}
                              </span>
                              {isPortfolioOwner && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.name}</span>
                                </>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              {isPortfolioOwner && item.status === 'submitted' && (
                                <button
                                  type="button"
                                  onClick={() => void handleMarkReviewed(item)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-emerald-700 hover:bg-emerald-50 transition-colors"
                                >
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Mark Reviewed</span>
                                </button>
                              )}
                              {canEdit && !isEditing && (
                                <button
                                  type="button"
                                  onClick={() => startEditing(item)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-[#0B0F17] transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Edit</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeleteInquiry(item.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>

                          {isEditing ? (
                            <div className="space-y-3 pt-1">
                              <input
                                type="text"
                                value={editDraft.subject}
                                maxLength={SUBJECT_MAX_LENGTH}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    subject: e.target.value,
                                  }))
                                }
                                aria-label="Edit subject"
                                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#0B0F17]"
                              />
                              <textarea
                                rows={3}
                                value={editDraft.message}
                                maxLength={MESSAGE_MAX_LENGTH}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    message: e.target.value,
                                  }))
                                }
                                aria-label="Edit message"
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#0B0F17]"
                              />
                              {editError && (
                                <p className="text-xs font-medium text-rose-600">
                                  {editError}
                                </p>
                              )}
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleSaveEdit(item)}
                                  className="px-3.5 py-1.5 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-[#2563EB] transition-colors"
                                >
                                  Save Changes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(null);
                                    setEditError(null);
                                  }}
                                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <p className="text-sm font-semibold text-[#0B0F17]">
                                {item.subject}
                              </p>
                              <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                                {item.message}
                              </p>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
