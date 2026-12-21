import {
  doc,
  getDoc,
  increment,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage } from '../firebase';
import {
  fuzzCoordinate,
  generateOtp,
  makeSafeId,
  truncate,
} from '../lib/validation';
import type {
  AppNotification,
  CollectionMethod,
  DeliveryStatus,
  DietaryType,
  Donation,
  DonationPrivateContact,
  DonorType,
  FoodCategory,
  FoodRequest,
  PublicProfile,
  RescueDrive,
  UserProfile,
  UserRole,
} from '../types';

export async function createOrUpdateProfile(params: {
  uid: string;
  displayName: string;
  email?: string;
  phone?: string;
  role: UserRole;
  organization?: string;
  city?: string;
  volunteerAvailable?: boolean;
  dietaryPref?: 'all' | 'veg' | 'non-veg';
}): Promise<UserProfile> {
  const now = new Date().toISOString();
  const userRef = doc(db, 'users', params.uid);
  const pubRef = doc(db, 'publicProfiles', params.uid);

  try {
    const [snap, pubSnap] = await Promise.all([getDoc(userRef), getDoc(pubRef)]);
    const existing = snap.exists() ? (snap.data() as UserProfile) : null;

    const profile: UserProfile = {
      uid: params.uid,
      displayName: truncate(params.displayName || 'FoodLoop Member', 120),
      ...(params.email ? { email: truncate(params.email, 160) } : existing?.email ? { email: existing.email } : {}),
      ...(params.phone !== undefined ? { phone: truncate(params.phone, 40) } : existing?.phone ? { phone: existing.phone } : {}),
      role: params.role,
      organization: truncate(params.organization ?? existing?.organization ?? '', 140),
      city: truncate(params.city ?? existing?.city ?? '', 120),
      isVerifiedNgo: existing?.isVerifiedNgo ?? false,
      volunteerAvailable: params.volunteerAvailable ?? existing?.volunteerAvailable ?? (params.role === 'volunteer'),
      dietaryPref: params.dietaryPref ?? existing?.dietaryPref ?? 'all',
      points: existing?.points ?? 0,
      mealsShared: existing?.mealsShared ?? 0,
      foodSavedKg: existing?.foodSavedKg ?? 0,
      completedDonations: existing?.completedDonations ?? 0,
      completedDeliveries: existing?.completedDeliveries ?? 0,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const pubProfile: PublicProfile = {
      uid: profile.uid,
      displayName: profile.displayName,
      role: profile.role,
      organization: profile.organization ?? '',
      city: profile.city ?? '',
      isVerifiedNgo: profile.isVerifiedNgo ?? false,
      volunteerAvailable: profile.volunteerAvailable ?? false,
      points: profile.points ?? 0,
      mealsShared: profile.mealsShared ?? 0,
      foodSavedKg: profile.foodSavedKg ?? 0,
      completedDonations: profile.completedDonations ?? 0,
      updatedAt: now,
    };

    const batch = writeBatch(db);
    if (existing) {
      batch.update(userRef, {
        displayName: profile.displayName,
        phone: profile.phone ?? '',
        role: profile.role,
        organization: profile.organization ?? '',
        city: profile.city ?? '',
        volunteerAvailable: profile.volunteerAvailable ?? false,
        dietaryPref: profile.dietaryPref ?? 'all',
        updatedAt: now,
      });
    } else {
      batch.set(userRef, profile);
    }

    if (pubSnap.exists()) {
      batch.update(pubRef, {
        displayName: pubProfile.displayName,
        role: pubProfile.role,
        organization: pubProfile.organization ?? '',
        city: pubProfile.city ?? '',
        volunteerAvailable: pubProfile.volunteerAvailable ?? false,
        updatedAt: now,
      });
    } else {
      batch.set(pubRef, {
        ...pubProfile,
        isVerifiedNgo: false,
        points: 0,
        mealsShared: 0,
        foodSavedKg: 0,
        completedDonations: 0,
      });
    }
    await batch.commit();
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function uploadDonationImage(file: File): Promise<string> {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Please upload a JPG, PNG, or WebP image.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be smaller than 5 MB.');
  }
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Please sign in before uploading an image.');
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const storageRef = ref(storage, `donations/${uid}/${Date.now()}.${ext}`);
  try {
    await uploadBytes(storageRef, file, { contentType: file.type });
    return await getDownloadURL(storageRef);
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (
      code === 'storage/bucket-not-found' ||
      code === 'storage/object-not-found' ||
      code === 'storage/unauthorized' ||
      code === 'storage/unknown'
    ) {
      throw new Error('Custom photo upload is not enabled on this project yet.');
    }
    throw error;
  }
}

export async function sendNotification(params: {
  userId: string;
  title: string;
  message: string;
  type: AppNotification['type'];
  relatedId?: string;
}): Promise<void> {
  const id = makeSafeId('ntf');
  const data: AppNotification = {
    id,
    userId: params.userId,
    title: truncate(params.title, 140),
    message: truncate(params.message, 400),
    type: params.type,
    ...(params.relatedId ? { relatedId: truncate(params.relatedId, 128) } : {}),
    read: false,
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'notifications', id), data);
  } catch (err) {
    console.warn('Notification send skipped:', err);
  }
}

export async function publishDonation(input: {
  donorId: string;
  donorName: string;
  donorType: DonorType;
  foodName: string;
  category: FoodCategory;
  description: string;
  imageUrl: string;
  quantity: number;
  unit: string;
  servings: number;
  dietary: DietaryType;
  preparedAt: string;
  expiresAt: string;
  allergens: string;
  ingredients: string;
  storageConditions: string;
  pickupWindow: string;
  exactAddress: string;
  neighborhood: string;
  lat: number;
  lng: number;
  contactPhone: string;
  contactEmail: string;
}): Promise<Donation> {
  if (input.foodName.trim().length < 2) {
    throw new Error('Food name must be at least 2 characters long.');
  }
  if (input.exactAddress.trim().length < 3) {
    throw new Error('Please provide a valid pickup address (at least 3 characters).');
  }
  if (!Number.isFinite(input.lat) || input.lat < -90 || input.lat > 90 || !Number.isFinite(input.lng) || input.lng < -180 || input.lng > 180) {
    throw new Error('Please select a valid pickup location on the map.');
  }
  const id = makeSafeId('don');
  const now = new Date().toISOString();

  const donation: Donation = {
    id,
    donorId: input.donorId,
    donorName: truncate(input.donorName, 140),
    donorType: input.donorType,
    foodName: truncate(input.foodName, 140),
    category: input.category,
    description: truncate(input.description, 1200),
    imageUrl: truncate(input.imageUrl, 500),
    quantity: input.quantity,
    remainingQuantity: input.quantity,
    unit: truncate(input.unit, 40),
    servings: input.servings,
    dietary: input.dietary,
    preparedAt: input.preparedAt,
    expiresAt: input.expiresAt,
    allergens: truncate(input.allergens, 300),
    ingredients: truncate(input.ingredients, 400),
    storageConditions: truncate(input.storageConditions, 240),
    pickupWindow: truncate(input.pickupWindow, 160),
    neighborhood: truncate(input.neighborhood || input.exactAddress.split(',').slice(-2).join(',').trim() || 'Local area', 180),
    approxLat: fuzzCoordinate(input.lat),
    approxLng: fuzzCoordinate(input.lng),
    status: 'Available',
    createdAt: now,
    updatedAt: now,
  };

  const privateContact: DonationPrivateContact = {
    donorId: input.donorId,
    exactAddress: truncate(input.exactAddress, 300),
    exactLat: input.lat,
    exactLng: input.lng,
    contactPhone: truncate(input.contactPhone, 40),
    contactEmail: truncate(input.contactEmail, 160),
    authorizedUids: [input.donorId],
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'donations', id), donation);
    batch.set(doc(db, 'donations', id, 'private', 'contact'), privateContact);
    await batch.commit();
    return donation;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `donations/${id}`);
  }
}

export async function updateDonationListing(
  donationId: string,
  updates: Partial<Pick<Donation, 'foodName' | 'description' | 'pickupWindow' | 'storageConditions' | 'allergens' | 'expiresAt' | 'status'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'donations', donationId), {
      ...updates,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `donations/${donationId}`);
  }
}

export async function deleteDonationListing(donationId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'donations', donationId, 'private', 'contact'));
    batch.delete(doc(db, 'donations', donationId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `donations/${donationId}`);
  }
}

export async function fetchPrivatePickupContact(donationId: string): Promise<DonationPrivateContact | null> {
  const path = `donations/${donationId}/private/contact`;
  try {
    const snap = await getDoc(doc(db, 'donations', donationId, 'private', 'contact'));
    return snap.exists() ? (snap.data() as DonationPrivateContact) : null;
  } catch (err) {
    console.warn('Protected pickup contact not authorized yet:', err);
    return null;
  }
}

/** Receiver creates a reservation request */
export async function createFoodRequest(params: {
  donation: Donation;
  receiverId: string;
  receiverName: string;
  requestedQuantity: number;
  notes?: string;
}): Promise<FoodRequest> {
  if (params.requestedQuantity <= 0 || params.requestedQuantity > params.donation.remainingQuantity) {
    throw new Error(`Please request between 1 and ${params.donation.remainingQuantity} ${params.donation.unit}.`);
  }
  const reqId = makeSafeId('req');
  const now = new Date().toISOString();
  const ratio = params.requestedQuantity / Math.max(1, params.donation.quantity);
  const requestedServings = Math.max(1, Math.round(params.donation.servings * ratio));

  const request: FoodRequest = {
    id: reqId,
    donationId: params.donation.id,
    foodName: params.donation.foodName,
    donorId: params.donation.donorId,
    donorName: params.donation.donorName,
    receiverId: params.receiverId,
    receiverName: truncate(params.receiverName, 140),
    requestedQuantity: params.requestedQuantity,
    requestedServings,
    unit: params.donation.unit,
    notes: truncate(params.notes ?? '', 500),
    status: 'Requested',
    collectionMethod: 'none',
    createdAt: now,
    updatedAt: now,
  };

  try {
    await runTransaction(db, async (tx) => {
      const donRef = doc(db, 'donations', params.donation.id);
      const donSnap = await tx.get(donRef);
      if (!donSnap.exists()) throw new Error('This donation is no longer available.');
      const liveDon = donSnap.data() as Donation;
      if (liveDon.status !== 'Available' && liveDon.status !== 'Requested') {
        throw new Error('This donation is no longer accepting new requests.');
      }
      if (params.requestedQuantity > liveDon.remainingQuantity) {
        throw new Error(`Only ${liveDon.remainingQuantity} ${liveDon.unit} remaining.`);
      }
      tx.set(doc(db, 'requests', reqId), request);
      tx.update(donRef, { status: 'Requested', updatedAt: now });
    });

    await sendNotification({
      userId: params.donation.donorId,
      title: 'New Food Request',
      message: `${params.receiverName} requested ${params.requestedQuantity} ${params.donation.unit} of "${params.donation.foodName}".`,
      type: 'request',
      relatedId: reqId,
    });
    return request;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `requests/${reqId}`);
  }
}

/** Donor atomically approves request, reserves quantity, generates OTP/QR, and unlocks pickup address */
export async function approveFoodRequest(req: FoodRequest): Promise<void> {
  const now = new Date().toISOString();
  const otp = generateOtp();
  const qrToken = `FL:${req.id}:${otp}`;

  try {
    await runTransaction(db, async (tx) => {
      const donRef = doc(db, 'donations', req.donationId);
      const reqRef = doc(db, 'requests', req.id);
      const privRef = doc(db, 'donations', req.donationId, 'private', 'contact');

      const [donSnap, reqSnap, privSnap] = await Promise.all([
        tx.get(donRef),
        tx.get(reqRef),
        tx.get(privRef),
      ]);
      if (!donSnap.exists() || !reqSnap.exists()) throw new Error('Listing or request not found.');

      const liveDon = donSnap.data() as Donation;
      const liveReq = reqSnap.data() as FoodRequest;
      if (liveReq.status !== 'Requested') throw new Error('Request has already been processed.');
      if (liveDon.remainingQuantity < liveReq.requestedQuantity) {
        throw new Error(`Insufficient remaining quantity (${liveDon.remainingQuantity} ${liveDon.unit} left).`);
      }

      const nextRemaining = liveDon.remainingQuantity - liveReq.requestedQuantity;
      const nextDonStatus = nextRemaining === 0 ? 'Donor Approved' : 'Available';

      tx.update(donRef, {
        remainingQuantity: nextRemaining,
        status: nextDonStatus,
        updatedAt: now,
      });
      tx.update(reqRef, {
        status: 'Donor Approved',
        handoverOtp: otp,
        qrToken,
        updatedAt: now,
      });

      if (privSnap.exists()) {
        const priv = privSnap.data() as DonationPrivateContact;
        const uids = Array.from(new Set([...(priv.authorizedUids ?? []), liveReq.receiverId])).slice(0, 30);
        tx.update(privRef, { authorizedUids: uids, updatedAt: now });
      }
    });

    await sendNotification({
      userId: req.receiverId,
      title: 'Request Approved!',
      message: `${req.donorName || 'The donor'} approved your request for "${req.foodName}". Choose Self-Pickup or Volunteer Delivery now.`,
      type: 'approval',
      relatedId: req.id,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `requests/${req.id}`);
  }
}

export async function rejectFoodRequest(req: FoodRequest): Promise<void> {
  const now = new Date().toISOString();
  try {
    await runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'requests', req.id);
      const donRef = doc(db, 'donations', req.donationId);
      const [reqSnap, donSnap] = await Promise.all([tx.get(reqRef), tx.get(donRef)]);
      if (!reqSnap.exists()) throw new Error('Request not found.');
      tx.update(reqRef, {
        status: 'Rejected',
        updatedAt: now,
      });
      if (donSnap.exists()) {
        const liveDon = donSnap.data() as Donation;
        if (liveDon.status === 'Requested' && liveDon.remainingQuantity > 0) {
          tx.update(donRef, {
            status: 'Available',
            updatedAt: now,
          });
        }
      }
    });
    await sendNotification({
      userId: req.receiverId,
      title: 'Request Declined',
      message: `Your request for "${req.foodName}" could not be fulfilled this time. Explore other nearby meals.`,
      type: 'rejection',
      relatedId: req.id,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `requests/${req.id}`);
  }
}

/** Receiver selects Self-Pickup or Volunteer Delivery */
export async function selectCollectionMethod(params: {
  request: FoodRequest;
  method: CollectionMethod;
  pickupSlot?: string;
  destinationAddress?: string;
  destinationLat?: number;
  destinationLng?: number;
}): Promise<void> {
  const now = new Date().toISOString();
  const nextStatus = params.method === 'self-pickup' ? 'Ready for Pickup' : 'Collection Method Selected';

  try {
    await updateDoc(doc(db, 'requests', params.request.id), {
      collectionMethod: params.method,
      status: nextStatus,
      ...(params.pickupSlot ? { pickupSlot: truncate(params.pickupSlot, 120) } : {}),
      ...(params.destinationAddress ? { destinationAddress: truncate(params.destinationAddress, 240) } : {}),
      ...(params.destinationLat !== undefined ? { destinationLat: params.destinationLat } : {}),
      ...(params.destinationLng !== undefined ? { destinationLng: params.destinationLng } : {}),
      updatedAt: now,
    });

    await sendNotification({
      userId: params.request.donorId,
      title: params.method === 'self-pickup' ? 'Self-Pickup Selected' : 'Volunteer Delivery Requested',
      message:
        params.method === 'self-pickup'
          ? `${params.request.receiverName} chose Self-Pickup${params.pickupSlot ? ` (${params.pickupSlot})` : ''} for "${params.request.foodName}".`
          : `${params.request.receiverName} requested a FoodLoop volunteer to deliver "${params.request.foodName}".`,
      type: 'delivery',
      relatedId: params.request.id,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `requests/${params.request.id}`);
  }
}

export async function authorizeUserForPickupAddress(donationId: string, uidToAdd: string): Promise<void> {
  const privRef = doc(db, 'donations', donationId, 'private', 'contact');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(privRef);
      if (!snap.exists()) return;
      const priv = snap.data() as DonationPrivateContact;
      const nextUids = Array.from(new Set([...(priv.authorizedUids ?? []), uidToAdd])).slice(0, 30);
      tx.update(privRef, { authorizedUids: nextUids, updatedAt: new Date().toISOString() });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `donations/${donationId}/private/contact`);
  }
}

/** Volunteer atomically claims an open delivery request */
export async function acceptDeliveryTask(params: {
  request: FoodRequest;
  volunteerId: string;
  volunteerName: string;
}): Promise<void> {
  const now = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'requests', params.request.id);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) throw new Error('Delivery task not found.');

      const liveReq = reqSnap.data() as FoodRequest;
      if (liveReq.volunteerId) throw new Error('Another volunteer has already accepted this delivery.');
      if (liveReq.status !== 'Collection Method Selected') {
        throw new Error('This delivery task is no longer open.');
      }

      tx.update(reqRef, {
        volunteerId: params.volunteerId,
        volunteerName: truncate(params.volunteerName, 120),
        status: 'Ready for Pickup',
        updatedAt: now,
      });

      const delRef = doc(db, 'deliveries', params.request.id);
      tx.set(delRef, {
        requestId: params.request.id,
        donationId: liveReq.donationId,
        foodName: truncate(liveReq.foodName ?? 'Food Donation', 140),
        donorId: liveReq.donorId,
        receiverId: liveReq.receiverId,
        volunteerId: params.volunteerId,
        volunteerName: truncate(params.volunteerName, 120),
        status: 'assigned',
        locationSharingActive: false,
        ...(liveReq.destinationAddress ? { dropoffAddress: truncate(liveReq.destinationAddress, 240) } : {}),
        ...(typeof liveReq.destinationLat === 'number' && Number.isFinite(liveReq.destinationLat) ? { dropoffLat: liveReq.destinationLat } : {}),
        ...(typeof liveReq.destinationLng === 'number' && Number.isFinite(liveReq.destinationLng) ? { dropoffLng: liveReq.destinationLng } : {}),
        updatedAt: now,
      });
    });

    await Promise.all([
      sendNotification({
        userId: params.request.donorId,
        title: 'Volunteer Assigned',
        message: `${params.volunteerName} accepted pickup for "${params.request.foodName}". Open My Dashboard to share the exact pickup address.`,
        type: 'volunteer',
        relatedId: params.request.id,
      }),
      sendNotification({
        userId: params.request.receiverId,
        title: 'Volunteer On The Way',
        message: `${params.volunteerName} will pick up and deliver "${params.request.foodName}".`,
        type: 'volunteer',
        relatedId: params.request.id,
      }),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `deliveries/${params.request.id}`);
  }
}

export async function updateDeliveryProgress(
  requestId: string,
  status: DeliveryStatus,
  coords?: { lat: number; lng: number } | null,
  locationSharingActive?: boolean
): Promise<void> {
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    status,
    updatedAt: now,
  };
  if (locationSharingActive !== undefined) {
    payload.locationSharingActive = locationSharingActive;
  }
  if (status === 'delivered' || status === 'cancelled') {
    payload.locationSharingActive = false;
  } else if (coords) {
    payload.currentLat = coords.lat;
    payload.currentLng = coords.lng;
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'deliveries', requestId), payload);
    if (status === 'picked_up' || status === 'en_route_dropoff') {
      batch.update(doc(db, 'requests', requestId), {
        status: 'In Transit',
        updatedAt: now,
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `deliveries/${requestId}`);
  }
}

/** Verify OTP or QR token and atomically complete the donation handover */
export async function verifyHandoverAndComplete(params: {
  request: FoodRequest;
  enteredCode: string;
}): Promise<void> {
  const cleaned = params.enteredCode.trim();
  const validOtp = params.request.handoverOtp && cleaned === params.request.handoverOtp;
  const validQr = params.request.qrToken && cleaned === params.request.qrToken;
  if (!validOtp && !validQr) {
    throw new Error('Invalid OTP or QR verification code. Please check the receiver\'s handover pass.');
  }

  const now = new Date().toISOString();
  const meals = params.request.requestedServings || 1;
  const kgSaved = Math.max(0.5, Number((meals * 0.4).toFixed(1)));
  const pointsEarned = meals * 5;

  try {
    await runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'requests', params.request.id);
      const donRef = doc(db, 'donations', params.request.donationId);
      const delRef = doc(db, 'deliveries', params.request.id);

      // All reads MUST execute before any writes in Firestore transactions
      const [donSnap, reqSnap, delSnap] = await Promise.all([
        tx.get(donRef),
        tx.get(reqRef),
        tx.get(delRef),
      ]);
      if (!reqSnap.exists()) throw new Error('Request not found.');
      const liveReq = reqSnap.data() as FoodRequest;
      if (liveReq.status === 'Completed') throw new Error('Handover already verified.');

      tx.update(reqRef, { status: 'Completed', updatedAt: now });

      if (donSnap.exists()) {
        const liveDon = donSnap.data() as Donation;
        if (
          liveDon.remainingQuantity === 0 &&
          liveDon.status !== 'Completed' &&
          auth.currentUser?.uid === liveDon.donorId
        ) {
          tx.update(donRef, { status: 'Completed', updatedAt: now });
        }
      }

      if (liveReq.collectionMethod === 'volunteer-delivery' && liveReq.volunteerId && delSnap.exists()) {
        tx.update(delRef, {
          status: 'delivered',
          locationSharingActive: false,
          updatedAt: now,
        });
      }
    });

    // Atomically update donor impact counters when donor verifies handover
    const currentUid = auth.currentUser?.uid;
    if (currentUid === params.request.donorId) {
      const userRef = doc(db, 'users', currentUid);
      const pubRef = doc(db, 'publicProfiles', currentUid);
      const [userSnap, pubSnap] = await Promise.all([getDoc(userRef), getDoc(pubRef)]);
      const statsBatch = writeBatch(db);
      if (userSnap.exists()) {
        statsBatch.update(userRef, {
          mealsShared: increment(meals),
          foodSavedKg: increment(kgSaved),
          points: increment(pointsEarned),
          completedDonations: increment(1),
          updatedAt: now,
        });
      }
      if (pubSnap.exists()) {
        statsBatch.update(pubRef, {
          mealsShared: increment(meals),
          foodSavedKg: increment(kgSaved),
          points: increment(pointsEarned),
          completedDonations: increment(1),
          updatedAt: now,
        });
      }
      if (userSnap.exists() || pubSnap.exists()) {
        await statsBatch.commit();
      }
    }

    await Promise.all([
      sendNotification({
        userId: params.request.donorId,
        title: 'Donation Completed!',
        message: `Handover verified for "${params.request.foodName}" (~${meals} meals shared, ${kgSaved} kg saved).`,
        type: 'completion',
        relatedId: params.request.id,
      }),
      sendNotification({
        userId: params.request.receiverId,
        title: 'Food Received & Verified',
        message: `Thank you for confirming receipt of "${params.request.foodName}".`,
        type: 'completion',
        relatedId: params.request.id,
      }),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `requests/${params.request.id}`);
  }
}

export async function createRescueDrive(params: {
  creatorId: string;
  ngoName: string;
  title: string;
  description: string;
  category: string;
  targetMeals: number;
  deadline: string;
}): Promise<RescueDrive> {
  const id = makeSafeId('drv');
  const now = new Date().toISOString();
  const drive: RescueDrive = {
    id,
    creatorId: params.creatorId,
    ngoName: truncate(params.ngoName, 140),
    title: truncate(params.title, 140),
    description: truncate(params.description, 600),
    category: truncate(params.category, 60),
    targetMeals: params.targetMeals,
    pledgedMeals: 0,
    deadline: params.deadline,
    status: 'Active',
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'rescueDrives', id), drive);
    return drive;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rescueDrives/${id}`);
  }
}

export async function pledgeToRescueDrive(params: {
  drive: RescueDrive;
  donorId: string;
  donorName: string;
  meals: number;
  note?: string;
}): Promise<void> {
  if (!Number.isFinite(params.meals) || params.meals <= 0 || params.meals > 10000) {
    throw new Error('Please pledge between 1 and 10,000 meals.');
  }
  const pledgeId = makeSafeId('plg');
  const now = new Date().toISOString();
  try {
    await runTransaction(db, async (tx) => {
      const drvRef = doc(db, 'rescueDrives', params.drive.id);
      const drvSnap = await tx.get(drvRef);
      if (!drvSnap.exists()) throw new Error('Rescue drive not found.');
      const liveDrive = drvSnap.data() as RescueDrive;
      if (liveDrive.status !== 'Active') {
        throw new Error('This rescue drive is no longer accepting new pledges.');
      }
      const nextMeals = liveDrive.pledgedMeals + params.meals;
      if (nextMeals > 200000) {
        throw new Error('This pledge exceeds the maximum allowed meals for this drive.');
      }
      const nextStatus = nextMeals >= liveDrive.targetMeals ? 'Fulfilled' : 'Active';

      tx.set(doc(db, 'rescueDrives', params.drive.id, 'pledges', pledgeId), {
        id: pledgeId,
        donorId: params.donorId,
        donorName: truncate(params.donorName, 120),
        meals: params.meals,
        note: truncate(params.note ?? '', 240),
        createdAt: now,
      });
      tx.update(drvRef, {
        pledgedMeals: nextMeals,
        status: nextStatus,
        updatedAt: now,
      });
    });

    await sendNotification({
      userId: params.drive.creatorId,
      title: 'New Rescue Together Pledge',
      message: `${params.donorName} pledged ${params.meals} meals toward "${params.drive.title}".`,
      type: 'general',
      relatedId: params.drive.id,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rescueDrives/${params.drive.id}/pledges/${pledgeId}`);
  }
}

export async function submitReview(params: {
  authorId: string;
  authorName: string;
  authorRole: string;
  donationId: string;
  targetUserId: string;
  rating: number;
  comment: string;
}): Promise<void> {
  const id = makeSafeId('rev');
  try {
    await setDoc(doc(db, 'reviews', id), {
      id,
      authorId: params.authorId,
      authorName: truncate(params.authorName, 120),
      authorRole: truncate(params.authorRole, 40),
      donationId: params.donationId,
      targetUserId: params.targetUserId,
      rating: Math.max(1, Math.min(5, Math.round(params.rating))),
      comment: truncate(params.comment, 500),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviews/${id}`);
  }
}

export async function submitListingReport(params: {
  reporterId: string;
  donationId: string;
  reason: string;
  details: string;
}): Promise<void> {
  const id = makeSafeId('rpt');
  try {
    await setDoc(doc(db, 'reports', id), {
      id,
      reporterId: params.reporterId,
      donationId: params.donationId,
      reason: truncate(params.reason, 120),
      details: truncate(params.details, 600),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}
