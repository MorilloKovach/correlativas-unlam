import { useState, useEffect, useRef } from 'react';
import { loadFirestore } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';

export interface FriendProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
}

export interface FriendRequest {
  fromUid: string;
  email: string;
  displayName: string;
  photoURL: string;
  status: 'pending';
}

const USERS_CACHE_TTL_MS = 60_000;

function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function useFriends() {
  const { user } = useAuth();
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const usersCacheRef = useRef<{ data: FriendProfile[]; fetchedAt: number } | null>(null);

  // Escuchar amigos y solicitudes
  useEffect(() => {
    if (!user) {
      setFriends([]);
      setRequests([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let unsubRequests: (() => void) | undefined;
    let unsubFriends: (() => void) | undefined;

    loadFirestore()
      .then(({ db, collection, onSnapshot }) => {
        if (cancelled) return;

        // Listener de solicitudes
        const requestsRef = collection(db, 'users', user.uid, 'requests');
        unsubRequests = onSnapshot(requestsRef, (snapshot) => {
          const reqs: FriendRequest[] = [];
          snapshot.forEach((d) => {
            reqs.push({ fromUid: d.id, ...d.data() } as FriendRequest);
          });
          setRequests(reqs);
        });

        // Listener de amigos
        const friendsRef = collection(db, 'users', user.uid, 'friends');
        unsubFriends = onSnapshot(friendsRef, (snapshot) => {
          const frs: FriendProfile[] = [];
          snapshot.forEach((d) => {
            frs.push({ uid: d.id, ...d.data() } as FriendProfile);
          });
          setFriends(frs);
          setLoading(false);
        });
      })
      .catch((error) => {
        console.error('Error initializing friends listeners:', error);
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      unsubRequests?.();
      unsubFriends?.();
    };
  }, [user]);

  const searchUsers = async (queryStr: string): Promise<FriendProfile[]> => {
    try {
      const qStrNorm = normalizeText(queryStr);
      if (!qStrNorm) return [];

      const now = Date.now();
      let allUsers: FriendProfile[];

      if (usersCacheRef.current && now - usersCacheRef.current.fetchedAt < USERS_CACHE_TTL_MS) {
        allUsers = usersCacheRef.current.data;
      } else {
        const { db, collection, getDocs } = await loadFirestore();
        const usersSnap = await getDocs(collection(db, 'users'));
        const fetched: FriendProfile[] = [];
        usersSnap.forEach((d) => {
          const data = d.data();
          fetched.push({
            uid: d.id,
            email: data.email || '',
            displayName: data.displayName || '',
            photoURL: data.photoURL || '',
          });
        });
        usersCacheRef.current = { data: fetched, fetchedAt: now };
        allUsers = fetched;
      }

      const results: FriendProfile[] = [];
      for (const u of allUsers) {
        if (
          normalizeText(u.email).includes(qStrNorm) ||
          normalizeText(u.displayName).includes(qStrNorm)
        ) {
          results.push(u);
        }
      }

      return results;
    } catch (error) {
      console.error('Error buscando usuarios:', error);
      return [];
    }
  };

  const sendFriendRequest = async (targetUid: string) => {
    if (!user) return false;
    try {
      const { db, doc, setDoc } = await loadFirestore();
      await setDoc(doc(db, 'users', targetUid, 'requests', user.uid), {
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
        status: 'pending',
        timestamp: Date.now(),
      });
      return true;
    } catch (error) {
      console.error('Error enviando solicitud:', error);
      return false;
    }
  };

  const acceptRequest = async (req: FriendRequest) => {
    if (!user) return;
    try {
      const { db, doc, setDoc, deleteDoc } = await loadFirestore();
      await setDoc(doc(db, 'users', user.uid, 'friends', req.fromUid), {
        email: req.email,
        displayName: req.displayName,
        photoURL: req.photoURL,
      });

      await setDoc(doc(db, 'users', req.fromUid, 'friends', user.uid), {
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
      });

      await deleteDoc(doc(db, 'users', user.uid, 'requests', req.fromUid));
    } catch (error) {
      console.error('Error aceptando solicitud:', error);
    }
  };

  const rejectRequest = async (fromUid: string) => {
    if (!user) return;
    try {
      const { db, doc, deleteDoc } = await loadFirestore();
      await deleteDoc(doc(db, 'users', user.uid, 'requests', fromUid));
    } catch (error) {
      console.error('Error rechazando solicitud:', error);
    }
  };

  const removeFriend = async (friendUid: string) => {
    if (!user) return;
    try {
      const { db, doc, deleteDoc } = await loadFirestore();
      await deleteDoc(doc(db, 'users', user.uid, 'friends', friendUid));
      await deleteDoc(doc(db, 'users', friendUid, 'friends', user.uid));
    } catch (error) {
      console.error('Error eliminando amigo:', error);
    }
  };

  return {
    friends,
    requests,
    loading,
    searchUsers,
    sendFriendRequest,
    acceptRequest,
    rejectRequest,
    removeFriend,
  };
}
