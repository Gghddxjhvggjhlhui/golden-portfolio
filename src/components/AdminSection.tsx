import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { useFirebase } from '../contexts/FirebaseContext';
import { PROFILE } from '../data/portfolioData';
import { db, handleFirestoreError, OperationType } from '../firebase';

interface AdminInquiryRecord {
  id: string;
  senderUid: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'submitted' | 'reviewed';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

type StatusFilter = 'all' | 'submitted' | 'reviewed';

interface EmailSettingsStatus {
  configured: boolean;
  enabled: boolean;
  source: 'oauth_admin' | 'oauth_env_refresh' | 'none';
  connectedEmail: string | null;
  recipientEmail: string | null;
  hasAccessToken: boolean;
  tokenExpiresAt: string | null;
  tokenExpired: boolean;
  connectionStatus: 'connected' | 'expired' | 'error' | 'not_configured';
  lastVerifiedAt: string | null;
  lastTestSentAt: string | null;
  lastTestMessageId: string | null;
  lastError: string | null;
}

interface ConnectionCheckReport {
  connected: boolean;
  message: string;
  errorDetail: string | null;
  status?: EmailSettingsStatus;
}

interface EmailFeedbackState {
  type: 'success' | 'error';
  message: string;
}

const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 100;
const EMAIL_MIN_LENGTH = 5;
const EMAIL_MAX_LENGTH = 254;
const SUBJECT_MIN_LENGTH = 3;
const SUBJECT_MAX_LENGTH = 150;
const MESSAGE_MIN_LENGTH = 15;
const MESSAGE_MAX_LENGTH = 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function formatDateTime(ts?: Timestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Syncing...';
  return ts.toDate().toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function AdminSection() {
  const {
    user,
    authReady,
    isSigningIn,
    signInWithGoogle,
    authorizeGmailWithGoogle,
    signOutUser,
  } = useFirebase();

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [inquiries, setInquiries] = useState<AdminInquiryRecord[]>([]);
  const [loadingInquiries, setLoadingInquiries] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [viewingInquiry, setViewingInquiry] = useState<AdminInquiryRecord | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [editingInquiry, setEditingInquiry] = useState<AdminInquiryRecord | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    email: string;
    subject: string;
    message: string;
    status: 'submitted' | 'reviewed';
  }>({
    name: '',
    email: '',
    subject: '',
    message: '',
    status: 'submitted',
  });
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [emailStatus, setEmailStatus] = useState<EmailSettingsStatus | null>(null);
  const [emailLoading, setEmailLoading] = useState(false);
  const [recipientEmailInput, setRecipientEmailInput] = useState(PROFILE.email);
  const [notificationsEnabledInput, setNotificationsEnabledInput] = useState(true);
  const [connectingGmail, setConnectingGmail] = useState(false);
  const [savingEmailPreferences, setSavingEmailPreferences] = useState(false);
  const [verifyingEmailConnection, setVerifyingEmailConnection] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [confirmClearEmail, setConfirmClearEmail] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<EmailFeedbackState | null>(null);
  const [backendAvailable, setBackendAvailable] = useState<boolean | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const isPortfolioOwner =
    Boolean(user?.emailVerified) && user?.email === PROFILE.email;

  useEffect(() => {
    let active = true;
    const checkBackend = async () => {
      try {
        const response = await fetch('/api/health');
        const contentType = response.headers.get('content-type') || '';
        if (!response.ok || !contentType.includes('application/json')) {
          if (active) setBackendAvailable(false);
          return;
        }
        const payload = (await response.json()) as { status?: string };
        if (active) setBackendAvailable(payload.status === 'ok');
      } catch {
        if (active) setBackendAvailable(false);
      }
    };
    void checkBackend();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!viewingInquiry && !editingInquiry) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setViewingInquiry(null);
        setEditingInquiry(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewingInquiry, editingInquiry]);

  const verifyBackendSession = useCallback(async (token: string): Promise<boolean> => {
    try {
      const response = await fetch('/api/admin/session', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        setAdminToken(null);
        setLoginError('Your admin session expired. Please sign in again.');
        return false;
      }
      return true;
    } catch {
      setLoginError('Unable to reach backend authentication service.');
      return false;
    }
  }, []);

  const syncEmailFormFromStatus = useCallback((status: EmailSettingsStatus) => {
    setEmailStatus(status);
    if (status.recipientEmail) {
      setRecipientEmailInput(status.recipientEmail);
    } else if (status.connectedEmail) {
      setRecipientEmailInput(status.connectedEmail);
    }
    setNotificationsEnabledInput(status.configured ? status.enabled : true);
  }, []);

  const loadEmailSettings = useCallback(
    async (token: string) => {
      setEmailLoading(true);
      try {
        const response = await fetch('/api/admin/email-settings', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 401) {
          setAdminToken(null);
          setLoginError('Your admin session expired. Please sign in again.');
          return;
        }
        if (!response.ok) {
          setEmailFeedback({
            type: 'error',
            message: 'Unable to load backend Gmail OAuth status.',
          });
          return;
        }
        const status = (await response.json()) as EmailSettingsStatus;
        syncEmailFormFromStatus(status);
      } catch {
        setEmailFeedback({
          type: 'error',
          message: 'Unable to reach backend email settings service.',
        });
      } finally {
        setEmailLoading(false);
      }
    },
    [syncEmailFormFromStatus]
  );

  useEffect(() => {
    if (!adminToken) {
      setEmailStatus(null);
      setEmailFeedback(null);
      setConfirmClearEmail(false);
      return;
    }
    void loadEmailSettings(adminToken);
  }, [adminToken, loadEmailSettings]);

  // Subscribe to all Firestore inquiries only when backend Admin session AND portfolio owner Firebase Auth are active
  useEffect(() => {
    if (!adminToken || !authReady || !isPortfolioOwner) {
      setInquiries([]);
      setLoadingInquiries(false);
      return;
    }

    setLoadingInquiries(true);
    const collectionPath = 'inquiries';
    const inquiriesQuery = query(collection(db, collectionPath));

    const unsubscribe = onSnapshot(
      inquiriesQuery,
      (snapshot) => {
        const records: AdminInquiryRecord[] = snapshot.docs.map((docSnap) => {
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

        records.sort((a, b) => {
          const aTime = a.createdAt?.toMillis?.() ?? Date.now();
          const bTime = b.createdAt?.toMillis?.() ?? Date.now();
          return bTime - aTime;
        });

        setInquiries(records);
        setViewingInquiry((prev) =>
          prev ? records.find((item) => item.id === prev.id) ?? prev : null
        );
        setLoadingInquiries(false);
      },
      (error) => {
        setLoadingInquiries(false);
        try {
          handleFirestoreError(error, OperationType.LIST, collectionPath);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    return () => unsubscribe();
  }, [adminToken, authReady, isPortfolioOwner]);

  const handleAdminLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!password) {
      setLoginError('Please enter the admin password.');
      return;
    }

    setLoginLoading(true);
    setLoginError(null);
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (response.status === 404 || !contentType.includes('application/json')) {
        setBackendAvailable(false);
        setLoginError(
          'Express backend API is unavailable on static hosting (such as GitHub Pages). Admin authentication and Gmail OAuth require running the Node/Express server.'
        );
        return;
      }

      const data = (await response.json()) as {
        authenticated?: boolean;
        token?: string;
        error?: string;
      };

      if (!response.ok || !data.authenticated || !data.token) {
        setLoginError(data.error || 'Authentication failed.');
        return;
      }

      setBackendAvailable(true);
      setAdminToken(data.token);
      setPassword('');
      setActionFeedback(null);
    } catch {
      setLoginError('Unable to verify credentials with the backend server.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleAdminLogout = async () => {
    if (adminToken) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      } catch {
        // Proceed with client session clear even if request fails
      }
    }
    setAdminToken(null);
    setViewingInquiry(null);
    setEditingInquiry(null);
    setConfirmDeleteId(null);
    setActionFeedback(null);
    setEmailStatus(null);
    setEmailFeedback(null);
  };

  const handleConnectGmailOAuth = async () => {
    if (!adminToken) return;

    const trimmedRecipient = recipientEmailInput.trim();
    if (trimmedRecipient && !EMAIL_PATTERN.test(trimmedRecipient)) {
      setEmailFeedback({
        type: 'error',
        message: 'Please enter a valid notification recipient email address.',
      });
      return;
    }

    setConnectingGmail(true);
    setEmailFeedback(null);
    try {
      const oauthResult = await authorizeGmailWithGoogle();
      const response = await fetch('/api/admin/gmail/connect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          accessToken: oauthResult.accessToken,
          recipientEmail: trimmedRecipient || oauthResult.email || undefined,
          enabled: notificationsEnabledInput,
        }),
      });

      if (response.status === 401) {
        setAdminToken(null);
        setLoginError('Your admin session expired. Please sign in again.');
        return;
      }

      const data = (await response.json()) as EmailSettingsStatus & {
        error?: string;
        status?: EmailSettingsStatus;
      };

      if (!response.ok) {
        if (data.status) setEmailStatus(data.status);
        setEmailFeedback({
          type: 'error',
          message: data.error || 'Unable to verify Gmail OAuth 2.0 connection.',
        });
        return;
      }

      syncEmailFormFromStatus(data);
      setConfirmClearEmail(false);
      setEmailFeedback({
        type: 'success',
        message: `Connected Gmail via OAuth 2.0 for ${data.connectedEmail}. OAuth token is encrypted and stored only on the backend.`,
      });
    } catch (error) {
      setEmailFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to complete Gmail OAuth 2.0 authorization.',
      });
    } finally {
      setConnectingGmail(false);
    }
  };

  const handleSaveEmailPreferences = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!adminToken || !emailStatus?.configured) return;

    const trimmedRecipient = recipientEmailInput.trim();
    if (!trimmedRecipient || !EMAIL_PATTERN.test(trimmedRecipient)) {
      setEmailFeedback({
        type: 'error',
        message: 'Please enter a valid notification recipient email address.',
      });
      return;
    }

    setSavingEmailPreferences(true);
    setEmailFeedback(null);
    try {
      const response = await fetch('/api/admin/email-settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          recipientEmail: trimmedRecipient,
          enabled: notificationsEnabledInput,
        }),
      });

      if (response.status === 401) {
        setAdminToken(null);
        setLoginError('Your admin session expired. Please sign in again.');
        return;
      }

      const data = (await response.json()) as EmailSettingsStatus & {
        error?: string;
        status?: EmailSettingsStatus;
      };

      if (!response.ok) {
        if (data.status) setEmailStatus(data.status);
        setEmailFeedback({
          type: 'error',
          message: data.error || 'Failed to save notification preferences.',
        });
        return;
      }

      syncEmailFormFromStatus(data);
      setEmailFeedback({
        type: 'success',
        message: `Notification recipient updated to ${data.recipientEmail}.`,
      });
    } catch {
      setEmailFeedback({
        type: 'error',
        message: 'Unable to reach backend server while saving email preferences.',
      });
    } finally {
      setSavingEmailPreferences(false);
    }
  };

  const handleVerifyEmailConnection = async () => {
    if (!adminToken) return;
    setVerifyingEmailConnection(true);
    setEmailFeedback(null);
    try {
      const response = await fetch('/api/admin/email-settings/verify', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });

      if (response.status === 401) {
        setAdminToken(null);
        setLoginError('Your admin session expired. Please sign in again.');
        return;
      }

      let data: Partial<ConnectionCheckReport> & { error?: string } = {};
      try {
        data = (await response.json()) as Partial<ConnectionCheckReport> & { error?: string };
      } catch {
        data = {};
      }

      if (data.status) {
        syncEmailFormFromStatus(data.status);
      }

      if (!response.ok || data.connected !== true) {
        setEmailFeedback({
          type: 'error',
          message:
            data.message ||
            data.errorDetail ||
            data.error ||
            'Not Connected — Gmail OAuth 2.0 token could not be verified on the backend.',
        });
        return;
      }

      setEmailFeedback({
        type: 'success',
        message:
          data.message ||
          `Connected — Verified Gmail OAuth 2.0 token for ${
            data.status?.connectedEmail || 'configured account'
          }.`,
      });
    } catch {
      setEmailFeedback({
        type: 'error',
        message:
          'Not Connected — Unable to reach the backend server to verify Gmail OAuth 2.0 connection.',
      });
    } finally {
      setVerifyingEmailConnection(false);
    }
  };

  const handleSendTestEmail = async () => {
    if (!adminToken) return;

    const trimmedRecipient = recipientEmailInput.trim();
    if (trimmedRecipient && !EMAIL_PATTERN.test(trimmedRecipient)) {
      setEmailFeedback({
        type: 'error',
        message: 'Please enter a valid notification recipient email address before sending a test email.',
      });
      return;
    }

    setSendingTestEmail(true);
    setEmailFeedback(null);
    try {
      const response = await fetch('/api/admin/email-settings/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          recipientEmail: trimmedRecipient || undefined,
        }),
      });

      if (response.status === 401) {
        setAdminToken(null);
        setLoginError('Your admin session expired. Please sign in again.');
        return;
      }

      let data: {
        success?: boolean;
        error?: string;
        status?: EmailSettingsStatus;
        delivery?: {
          messageId: string;
          recipientEmail: string;
          sentAt: string;
        };
      } = {};
      try {
        data = (await response.json()) as typeof data;
      } catch {
        data = {};
      }

      if (data.status) {
        syncEmailFormFromStatus(data.status);
      }

      if (!response.ok || !data.success || !data.delivery) {
        setEmailFeedback({
          type: 'error',
          message:
            data.error ||
            `Test email failed (HTTP ${response.status}). Ensure Gmail is connected with gmail.send permission.`,
        });
        return;
      }

      setEmailFeedback({
        type: 'success',
        message: `Test email delivered via Gmail OAuth 2.0 to ${data.delivery.recipientEmail} (Message ID: ${data.delivery.messageId}).`,
      });
    } catch {
      setEmailFeedback({
        type: 'error',
        message: 'Unable to reach backend server to send test email.',
      });
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleClearEmailSettings = async () => {
    if (!adminToken) return;
    try {
      const response = await fetch('/api/admin/email-settings', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (response.status === 401) {
        setAdminToken(null);
        setLoginError('Your admin session expired. Please sign in again.');
        return;
      }
      const status = (await response.json()) as EmailSettingsStatus;
      setEmailStatus(status);
      setConfirmClearEmail(false);
      setEmailFeedback({
        type: 'success',
        message: 'Gmail OAuth connection disconnected and backend token cleared.',
      });
    } catch {
      setEmailFeedback({
        type: 'error',
        message: 'Unable to disconnect Gmail OAuth right now.',
      });
    }
  };

  const handleOpenReview = async (record: AdminInquiryRecord) => {
    setViewingInquiry(record);
    setReviewLoading(true);
    const docPath = `inquiries/${record.id}`;
    try {
      const snap = await getDoc(doc(db, 'inquiries', record.id));
      if (snap.exists()) {
        const data = snap.data();
        setViewingInquiry({
          id: snap.id,
          senderUid: String(data.senderUid || ''),
          name: String(data.name || ''),
          email: String(data.email || ''),
          subject: String(data.subject || ''),
          message: String(data.message || ''),
          status: data.status === 'reviewed' ? 'reviewed' : 'submitted',
          createdAt: (data.createdAt as Timestamp | undefined) ?? null,
          updatedAt: (data.updatedAt as Timestamp | undefined) ?? null,
        });
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    } finally {
      setReviewLoading(false);
    }
  };

  const openEditModal = (record: AdminInquiryRecord) => {
    setEditingInquiry(record);
    setEditForm({
      name: record.name,
      email: record.email,
      subject: record.subject,
      message: record.message,
      status: record.status,
    });
    setEditError(null);
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingInquiry || !adminToken) return;

    const trimmedName = editForm.name.trim();
    const trimmedEmail = editForm.email.trim();
    const trimmedSubject = editForm.subject.trim();
    const trimmedMessage = editForm.message.trim();

    if (trimmedName.length < NAME_MIN_LENGTH || trimmedName.length > NAME_MAX_LENGTH) {
      setEditError(`Name must be ${NAME_MIN_LENGTH}–${NAME_MAX_LENGTH} characters.`);
      return;
    }
    if (
      trimmedEmail.length < EMAIL_MIN_LENGTH ||
      trimmedEmail.length > EMAIL_MAX_LENGTH ||
      !EMAIL_PATTERN.test(trimmedEmail)
    ) {
      setEditError('Please enter a valid email address.');
      return;
    }
    if (
      trimmedSubject.length < SUBJECT_MIN_LENGTH ||
      trimmedSubject.length > SUBJECT_MAX_LENGTH
    ) {
      setEditError(`Subject must be ${SUBJECT_MIN_LENGTH}–${SUBJECT_MAX_LENGTH} characters.`);
      return;
    }
    if (
      trimmedMessage.length < MESSAGE_MIN_LENGTH ||
      trimmedMessage.length > MESSAGE_MAX_LENGTH
    ) {
      setEditError(`Message must be ${MESSAGE_MIN_LENGTH}–${MESSAGE_MAX_LENGTH} characters.`);
      return;
    }

    setIsSavingEdit(true);
    setEditError(null);

    const sessionValid = await verifyBackendSession(adminToken);
    if (!sessionValid) {
      setIsSavingEdit(false);
      return;
    }

    const docPath = `inquiries/${editingInquiry.id}`;
    try {
      await updateDoc(doc(db, 'inquiries', editingInquiry.id), {
        name: trimmedName,
        email: trimmedEmail,
        subject: trimmedSubject,
        message: trimmedMessage,
        status: editForm.status,
        updatedAt: serverTimestamp(),
      });
      setEditingInquiry(null);
      setActionFeedback('Inquiry record updated in Firestore.');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleReviewed = async (record: AdminInquiryRecord) => {
    if (!adminToken) return;
    const sessionValid = await verifyBackendSession(adminToken);
    if (!sessionValid) return;

    const nextStatus = record.status === 'reviewed' ? 'submitted' : 'reviewed';
    const docPath = `inquiries/${record.id}`;
    try {
      await updateDoc(doc(db, 'inquiries', record.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setViewingInquiry((prev) =>
        prev && prev.id === record.id ? { ...prev, status: nextStatus } : prev
      );
      setActionFeedback(
        nextStatus === 'reviewed' ? 'Inquiry marked as reviewed.' : 'Inquiry reopened as submitted.'
      );
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  };

  const handleDelete = async (id: string) => {
    if (!adminToken) return;
    const sessionValid = await verifyBackendSession(adminToken);
    if (!sessionValid) return;

    const docPath = `inquiries/${id}`;
    try {
      await deleteDoc(doc(db, 'inquiries', id));
      setConfirmDeleteId(null);
      if (viewingInquiry?.id === id) {
        setViewingInquiry(null);
      }
      setActionFeedback('Inquiry record deleted from Firestore.');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, docPath);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  };

  const filteredInquiries = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return inquiries.filter((item) => {
      const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
      const matchesSearch =
        !term ||
        item.name.toLowerCase().includes(term) ||
        item.email.toLowerCase().includes(term) ||
        item.subject.toLowerCase().includes(term);
      return matchesStatus && matchesSearch;
    });
  }, [inquiries, searchQuery, statusFilter]);

  const counts = useMemo(() => {
    const submitted = inquiries.filter((i) => i.status === 'submitted').length;
    const reviewed = inquiries.filter((i) => i.status === 'reviewed').length;
    return { total: inquiries.length, submitted, reviewed };
  }, [inquiries]);

  return (
    <section id="admin" className="py-16 sm:py-24 bg-white border-t border-slate-200/80">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-sm font-medium text-[#2563EB] mb-2">06 · Admin</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B0F17] text-balance">
              Admin Dashboard &amp; Inquiry Management.
            </h2>
          </div>

          {adminToken && (
            <button
              type="button"
              onClick={() => void handleAdminLogout()}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-[#0B0F17] hover:bg-slate-50 transition-colors self-start md:self-auto whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <span>Sign Out Admin</span>
            </button>
          )}
        </div>

        {!adminToken ? (
          <div className="max-w-lg rounded-2xl border border-slate-200 bg-[#F7F8FA] p-6 sm:p-8 shadow-sm">
            <div className="flex items-start gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-[#0B0F17]">
                  Admin Login
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Enter the administrator password to access and manage Firestore contact inquiries.
                </p>
              </div>
            </div>

            {backendAvailable === false && (
              <div
                role="status"
                className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 leading-relaxed space-y-1"
              >
                <p className="font-semibold">
                  Static Hosting Mode (No Express Backend Detected)
                </p>
                <p>
                  The portfolio, Google Sign-In, and Firestore Contact form run on static hosts like GitHub Pages, while backend Admin password login and Gmail OAuth 2.0 notifications require running the Express backend server.
                </p>
              </div>
            )}

            <form onSubmit={(e) => void handleAdminLogin(e)} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-sm font-semibold text-[#0B0F17] mb-1.5"
                >
                  Admin Password
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (loginError) setLoginError(null);
                    }}
                    aria-invalid={Boolean(loginError)}
                    aria-describedby={loginError ? 'admin-login-error' : undefined}
                    placeholder="Enter admin password"
                    className={`w-full min-h-[44px] pl-3.5 pr-11 py-2.5 rounded-lg border bg-white text-sm text-[#0B0F17] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 ${
                      loginError
                        ? 'border-rose-500 focus:border-rose-600'
                        : 'border-slate-200 focus:border-[#2563EB]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded text-slate-500 hover:text-[#0B0F17]"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {loginError && (
                  <p
                    id="admin-login-error"
                    className="mt-2 flex items-center gap-1.5 text-xs font-medium text-rose-600"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{loginError}</span>
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 rounded-lg bg-[#0B0F17] text-white text-sm font-semibold hover:bg-[#2563EB] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>{loginLoading ? 'Verifying...' : 'Unlock Dashboard'}</span>
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-10">
            {!authReady ? (
              <div className="rounded-2xl border border-slate-200 bg-[#F7F8FA] p-6 text-sm text-slate-600">
                Checking Firebase authentication state...
              </div>
            ) : !isPortfolioOwner ? (
          <div className="rounded-2xl border border-slate-200 bg-[#F7F8FA] p-6 sm:p-8 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-6 h-6 text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="font-display text-lg font-bold text-[#0B0F17]">
                  Connect Portfolio Owner Firebase Account
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                  Backend admin password verified. To read, edit, and delete records in the Firestore{' '}
                  <code className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border border-slate-200">
                    inquiries
                  </code>{' '}
                  collection under security rules, sign in with the verified portfolio owner Google account ({PROFILE.email}).
                </p>
                {user && (
                  <p className="text-xs text-rose-600 font-medium pt-1">
                    Currently signed in as {user.email}. Please sign out and sign in with {PROFILE.email}.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {user ? (
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-[#0B0F17] hover:bg-slate-50 transition-colors"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Switch Google Account</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  disabled={isSigningIn}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0B0F17] text-white text-sm font-semibold hover:bg-[#2563EB] disabled:opacity-60 transition-colors"
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>{isSigningIn ? 'Signing In...' : 'Sign in with Google'}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-2xl bg-[#F7F8FA] divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              <div className="p-5 sm:p-6">
                <p className="text-xs font-medium text-slate-500 mb-1">Total Inquiries</p>
                <p className="font-display text-2xl font-bold text-[#0B0F17] tabular-nums">
                  {counts.total}
                </p>
              </div>
              <div className="p-5 sm:p-6">
                <p className="text-xs font-medium text-slate-500 mb-1">Pending Review</p>
                <p className="font-display text-2xl font-bold text-[#2563EB] tabular-nums">
                  {counts.submitted}
                </p>
              </div>
              <div className="p-5 sm:p-6">
                <p className="text-xs font-medium text-slate-500 mb-1">Reviewed</p>
                <p className="font-display text-2xl font-bold text-emerald-700 tabular-nums">
                  {counts.reviewed}
                </p>
              </div>
            </div>

            {/* Filter & Search Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div
                role="tablist"
                aria-label="Filter admin inquiries by status"
                className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start"
              >
                {(['all', 'submitted', 'reviewed'] as StatusFilter[]).map((tab) => {
                  const isSelected = statusFilter === tab;
                  const label =
                    tab === 'all' ? 'All' : tab === 'submitted' ? 'Submitted' : 'Reviewed';
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setStatusFilter(tab)}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-white text-[#0B0F17] shadow-sm'
                          : 'text-slate-600 hover:text-[#0B0F17]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-72">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, email, or subject..."
                  aria-label="Search inquiries"
                  className="w-full min-h-[40px] pl-10 pr-3.5 py-2 rounded-lg border border-slate-200 bg-[#F7F8FA] text-sm text-[#0B0F17] placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>

            {actionFeedback && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
              >
                <span>{actionFeedback}</span>
                <button
                  type="button"
                  onClick={() => setActionFeedback(null)}
                  className="underline font-semibold"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Inquiry List */}
            <div className="rounded-2xl border border-slate-200 bg-[#F7F8FA] overflow-hidden">
              {loadingInquiries ? (
                <p className="p-8 text-sm text-slate-500">Loading Firestore inquiries...</p>
              ) : filteredInquiries.length === 0 ? (
                <p className="p-8 text-sm text-slate-500">
                  {inquiries.length === 0
                    ? 'No inquiries stored in Firestore yet.'
                    : 'No inquiries match your current filter.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {filteredInquiries.map((record) => {
                    const isDeleting = confirmDeleteId === record.id;
                    return (
                      <article
                        key={record.id}
                        className="p-5 sm:p-6 bg-white hover:bg-[#FAFBFD] transition-colors space-y-3"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span
                                className={`font-semibold ${
                                  record.status === 'reviewed'
                                    ? 'text-emerald-700'
                                    : 'text-[#2563EB]'
                                }`}
                              >
                                {record.status === 'reviewed' ? 'Reviewed' : 'Submitted'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatDateTime(record.createdAt)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#0B0F17]">
                                {record.name}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{record.email}</span>
                            </div>
                            <h3 className="font-display text-lg font-semibold text-[#0B0F17] truncate">
                              {record.subject}
                            </h3>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleOpenReview(record)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B0F17] hover:bg-slate-50 transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                              <span>Review</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleToggleReviewed(record)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-emerald-700 hover:bg-emerald-50 transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {record.status === 'reviewed' ? 'Reopen' : 'Mark Reviewed'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditModal(record)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B0F17] hover:bg-slate-50 transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                              <span>Edit</span>
                            </button>

                            {isDeleting ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(record.id)}
                                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(record.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                          {record.message}
                        </p>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

            {/* Email Settings & Gmail OAuth 2.0 Notification Panel */}
            {(() => {
              const isGmailConnected = Boolean(
                emailStatus &&
                  emailStatus.connectionStatus === 'connected' &&
                  emailStatus.hasAccessToken &&
                  !emailStatus.tokenExpired &&
                  !emailStatus.lastError
              );
              const isTestEmailDelivered = Boolean(
                emailStatus?.lastTestSentAt && emailStatus?.lastTestMessageId
              );
              const isGmailBusy =
                connectingGmail || verifyingEmailConnection || sendingTestEmail;

              return (
                <div className="rounded-2xl border border-slate-200 bg-[#F7F8FA] p-6 sm:p-8 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-5">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                        <Mail className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-bold text-[#0B0F17]">
                          Email Settings
                        </h3>
                        <p className="text-sm text-slate-600 mt-1 max-w-2xl">
                          Authorize Gmail with Google OAuth 2.0 to automatically send email alerts when new contact inquiries are saved to Firestore. No Gmail passwords are required.
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {emailLoading ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          <span>Loading status...</span>
                        </span>
                      ) : isGmailConnected ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {emailStatus?.enabled
                              ? 'Connected · Alerts Active'
                              : 'Connected · Alerts Paused'}
                          </span>
                        </span>
                      ) : emailStatus?.connectionStatus === 'expired' || emailStatus?.tokenExpired ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800">
                          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>OAuth Session Expired</span>
                        </span>
                      ) : emailStatus?.connectionStatus === 'error' ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700">
                          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Connection Error</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600">
                          <span>Not Connected</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Live OAuth Connection & Test Email Status Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-slate-200 bg-white p-4 text-xs">
                    <div>
                      <span className="block text-slate-500 mb-1">OAuth Connection</span>
                      {isGmailConnected ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 break-all">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            Connected ({emailStatus?.connectedEmail || 'Authorized'})
                          </span>
                        </span>
                      ) : emailStatus?.connectionStatus === 'expired' || emailStatus?.tokenExpired ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Not Connected (Token Expired)</span>
                        </span>
                      ) : emailStatus?.connectionStatus === 'error' ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Not Connected (Verification Error)</span>
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-600">Not Connected</span>
                      )}
                      {emailStatus?.lastVerifiedAt && (
                        <span className="block text-[11px] text-slate-500 mt-1 tabular-nums">
                          Checked{' '}
                          {new Date(emailStatus.lastVerifiedAt).toLocaleTimeString([], {
                            hour: 'numeric',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      )}
                    </div>

                    <div>
                      <span className="block text-slate-500 mb-1">Notification Recipient</span>
                      <span className="font-semibold text-[#0B0F17] break-all">
                        {emailStatus?.recipientEmail ||
                          emailStatus?.connectedEmail ||
                          'Not configured'}
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-1">
                        {emailStatus?.source === 'oauth_admin'
                          ? 'Backend AES-256-GCM encrypted OAuth'
                          : emailStatus?.source === 'oauth_env_refresh'
                          ? 'Backend environment refresh OAuth'
                          : 'Authorize Gmail to store token on backend'}
                      </span>
                    </div>

                    <div>
                      <span className="block text-slate-500 mb-1">Test Email Delivery</span>
                      {isTestEmailDelivered && emailStatus?.lastTestSentAt ? (
                        <>
                          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              Delivered{' '}
                              {new Date(emailStatus.lastTestSentAt).toLocaleTimeString([], {
                                hour: 'numeric',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </span>
                          </span>
                          <span className="block text-[11px] text-slate-500 mt-1 font-mono truncate">
                            ID: {emailStatus.lastTestMessageId}
                          </span>
                        </>
                      ) : (
                        <span className="font-semibold text-slate-600">Not tested yet</span>
                      )}
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => void handleSaveEmailPreferences(e)}
                    noValidate
                    className="space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="email-settings-recipient"
                        className="block text-xs font-semibold text-[#0B0F17] mb-1.5"
                      >
                        Notification Recipient Email
                      </label>
                      <input
                        id="email-settings-recipient"
                        type="email"
                        autoComplete="email"
                        value={recipientEmailInput}
                        onChange={(e) => setRecipientEmailInput(e.target.value)}
                        placeholder={PROFILE.email}
                        className="w-full max-w-md min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm text-[#0B0F17] placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
                      />
                      <p className="mt-1.5 text-xs text-slate-500">
                        OAuth access tokens are encrypted and stored strictly on the backend, never in browser storage or Firestore.
                      </p>
                    </div>

                    <label className="inline-flex items-center gap-2.5 text-sm text-[#0B0F17] cursor-pointer">
                      <input
                        id="email-settings-enabled"
                        type="checkbox"
                        checked={notificationsEnabledInput}
                        onChange={(e) => setNotificationsEnabledInput(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                      />
                      <span>Send email notification automatically when a new inquiry is saved</span>
                    </label>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => void handleConnectGmailOAuth()}
                        disabled={isGmailBusy || isSigningIn}
                        className="inline-flex items-center justify-center gap-2.5 min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#0B0F17] hover:bg-slate-50 disabled:opacity-60 transition-colors shadow-2xs whitespace-nowrap"
                      >
                        {connectingGmail ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" aria-hidden="true" />
                        ) : (
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 48 48"
                            aria-hidden="true"
                            className="shrink-0"
                          >
                            <path
                              fill="#EA4335"
                              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                            />
                            <path
                              fill="#4285F4"
                              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                            />
                            <path
                              fill="#34A853"
                              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                            />
                          </svg>
                        )}
                        <span>
                          {connectingGmail
                            ? 'Authorizing Gmail...'
                            : isGmailConnected
                            ? 'Reconnect Gmail'
                            : 'Connect Gmail'}
                        </span>
                      </button>

                      {emailStatus?.configured && (
                        <button
                          type="submit"
                          disabled={savingEmailPreferences || isGmailBusy}
                          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-[#2563EB] disabled:opacity-60 transition-colors whitespace-nowrap"
                        >
                          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                          <span>{savingEmailPreferences ? 'Saving...' : 'Save Preferences'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleSendTestEmail()}
                        disabled={isGmailBusy}
                        className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#0B0F17] hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        {sendingTestEmail ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" aria-hidden="true" />
                        ) : (
                          <Send className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                        )}
                        <span>{sendingTestEmail ? 'Sending Test Email...' : 'Send Test Email'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleVerifyEmailConnection()}
                        disabled={isGmailBusy}
                        className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${verifyingEmailConnection ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{verifyingEmailConnection ? 'Checking...' : 'Check Connection'}</span>
                      </button>

                      {emailStatus?.configured &&
                        (confirmClearEmail ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleClearEmailSettings()}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                            >
                              Confirm Disconnect
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmClearEmail(false)}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmClearEmail(true)}
                            className="min-h-[42px] px-3 py-2 text-xs font-semibold text-rose-600 hover:text-rose-700"
                          >
                            Disconnect Gmail
                          </button>
                        ))}
                    </div>

                    {(connectingGmail || verifyingEmailConnection || sendingTestEmail) && (
                      <div
                        role="status"
                        className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900"
                      >
                        <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#2563EB]" aria-hidden="true" />
                        <span>
                          {connectingGmail
                            ? 'Waiting for Google OAuth 2.0 consent and verifying Gmail permission on backend...'
                            : verifyingEmailConnection
                            ? 'Checking live Gmail OAuth 2.0 connection and token validity on backend...'
                            : `Sending test email via Gmail REST API to ${
                                recipientEmailInput.trim() ||
                                emailStatus?.recipientEmail ||
                                emailStatus?.connectedEmail ||
                                PROFILE.email
                              }...`}
                        </span>
                      </div>
                    )}

                    {emailFeedback && (
                      <div
                        role={emailFeedback.type === 'error' ? 'alert' : 'status'}
                        className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
                          emailFeedback.type === 'success'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-rose-200 bg-rose-50 text-rose-700'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {emailFeedback.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          ) : (
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          )}
                          <span>{emailFeedback.message}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEmailFeedback(null)}
                          className="underline font-semibold shrink-0"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}

                    {!emailFeedback && emailStatus?.lastError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{emailStatus.lastError}</span>
                      </div>
                    )}
                  </form>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* Review Inquiry Detail Modal */}
      {viewingInquiry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-view-title"
          onClick={() => setViewingInquiry(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <span>Inquiry Details</span>
                {reviewLoading && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Refreshing...</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setViewingInquiry(null)}
                aria-label="Close inquiry details"
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="block text-xs font-medium text-slate-500 mb-0.5">Name</span>
                  <span className="font-semibold text-[#0B0F17]">{viewingInquiry.name}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-500 mb-0.5">Email</span>
                  <span className="font-semibold text-[#0B0F17] break-all">
                    {viewingInquiry.email}
                  </span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-500 mb-0.5">Status</span>
                  <span
                    className={`font-semibold ${
                      viewingInquiry.status === 'reviewed' ? 'text-emerald-700' : 'text-[#2563EB]'
                    }`}
                  >
                    {viewingInquiry.status === 'reviewed' ? 'Reviewed' : 'Submitted'}
                  </span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-500 mb-0.5">Date</span>
                  <span className="font-medium text-[#0B0F17] tabular-nums">
                    {formatDateTime(viewingInquiry.createdAt)}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200">
                <span className="block text-xs font-medium text-slate-500 mb-1">Subject</span>
                <h3
                  id="admin-view-title"
                  className="font-display text-lg font-bold text-[#0B0F17]"
                >
                  {viewingInquiry.subject}
                </h3>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-500 mb-1.5">Message</span>
                <div className="rounded-xl bg-[#F7F8FA] border border-slate-200 p-4 text-sm text-slate-700 whitespace-pre-line leading-relaxed max-h-60 overflow-y-auto">
                  {viewingInquiry.message}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
                <span className="text-xs text-slate-500 tabular-nums">
                  Updated: {formatDateTime(viewingInquiry.updatedAt)}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleReviewed(viewingInquiry)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-emerald-700 hover:bg-emerald-50 transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {viewingInquiry.status === 'reviewed' ? 'Reopen' : 'Mark Reviewed'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingInquiry;
                      setViewingInquiry(null);
                      openEditModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B0F17] hover:bg-slate-50 transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingInquiry(null)}
                    className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-[#2563EB] transition-colors"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Inquiry Modal */}
      {editingInquiry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-edit-title"
          onClick={() => setEditingInquiry(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
              <h3
                id="admin-edit-title"
                className="font-display text-lg font-bold text-[#0B0F17]"
              >
                Edit Inquiry Record
              </h3>
              <button
                type="button"
                onClick={() => setEditingInquiry(null)}
                aria-label="Close edit dialog"
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveEdit(e)} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="edit-name"
                    className="block text-xs font-semibold text-[#0B0F17] mb-1"
                  >
                    Name
                  </label>
                  <input
                    id="edit-name"
                    type="text"
                    maxLength={NAME_MAX_LENGTH}
                    value={editForm.name}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-[#F7F8FA] text-sm text-[#0B0F17] focus:bg-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-email"
                    className="block text-xs font-semibold text-[#0B0F17] mb-1"
                  >
                    Email
                  </label>
                  <input
                    id="edit-email"
                    type="email"
                    maxLength={EMAIL_MAX_LENGTH}
                    value={editForm.email}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, email: e.target.value }))}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-[#F7F8FA] text-sm text-[#0B0F17] focus:bg-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-subject"
                    className="block text-xs font-semibold text-[#0B0F17] mb-1"
                  >
                    Subject
                  </label>
                  <input
                    id="edit-subject"
                    type="text"
                    maxLength={SUBJECT_MAX_LENGTH}
                    value={editForm.subject}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, subject: e.target.value }))
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-[#F7F8FA] text-sm text-[#0B0F17] focus:bg-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-status"
                    className="block text-xs font-semibold text-[#0B0F17] mb-1"
                  >
                    Status
                  </label>
                  <select
                    id="edit-status"
                    value={editForm.status}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        status: e.target.value === 'reviewed' ? 'reviewed' : 'submitted',
                      }))
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-[#F7F8FA] text-sm text-[#0B0F17] focus:bg-white focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="submitted">Submitted</option>
                    <option value="reviewed">Reviewed</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-message"
                  className="block text-xs font-semibold text-[#0B0F17] mb-1"
                >
                  Message
                </label>
                <textarea
                  id="edit-message"
                  rows={4}
                  maxLength={MESSAGE_MAX_LENGTH}
                  value={editForm.message}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, message: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#F7F8FA] text-sm text-[#0B0F17] focus:bg-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              {editError && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-rose-600">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{editError}</span>
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingInquiry(null)}
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="min-h-[40px] px-5 py-2 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-[#2563EB] disabled:opacity-60 transition-colors"
                >
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
