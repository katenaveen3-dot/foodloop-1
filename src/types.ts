export type UserRole = 'donor' | 'receiver' | 'volunteer';

export type DonorType = 'restaurant' | 'hotel' | 'household' | 'event' | 'supermarket';

export type FoodCategory =
  | 'Cooked meals'
  | 'Fruits and vegetables'
  | 'Bakery items'
  | 'Packaged food'
  | 'Dairy products'
  | 'Grocery items'
  | 'Event surplus food';

export type DietaryType = 'veg' | 'non-veg';

export type DonationStatus =
  | 'Available'
  | 'Requested'
  | 'Donor Approved'
  | 'Collection Method Selected'
  | 'Ready for Pickup'
  | 'In Transit'
  | 'Completed'
  | 'Cancelled'
  | 'Expired';

export type RequestStatus =
  | 'Requested'
  | 'Donor Approved'
  | 'Rejected'
  | 'Collection Method Selected'
  | 'Ready for Pickup'
  | 'In Transit'
  | 'Completed'
  | 'Cancelled';

export type CollectionMethod = 'none' | 'self-pickup' | 'volunteer-delivery';

export type DeliveryStatus =
  | 'assigned'
  | 'en_route_pickup'
  | 'picked_up'
  | 'en_route_dropoff'
  | 'delivered'
  | 'cancelled';

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  phone?: string;
  role: UserRole;
  organization?: string;
  city?: string;
  isVerifiedNgo?: boolean;
  volunteerAvailable?: boolean;
  dietaryPref?: 'all' | 'veg' | 'non-veg';
  points?: number;
  mealsShared?: number;
  foodSavedKg?: number;
  completedDonations?: number;
  completedDeliveries?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  organization?: string;
  city?: string;
  isVerifiedNgo?: boolean;
  volunteerAvailable?: boolean;
  points?: number;
  mealsShared?: number;
  foodSavedKg?: number;
  completedDonations?: number;
  approxLat?: number;
  approxLng?: number;
  updatedAt: string;
}

export interface Donation {
  id: string;
  donorId: string;
  donorName: string;
  donorType: DonorType;
  foodName: string;
  category: FoodCategory;
  description?: string;
  imageUrl?: string;
  quantity: number;
  remainingQuantity: number;
  unit: string;
  servings: number;
  dietary: DietaryType;
  preparedAt?: string;
  expiresAt: string;
  allergens?: string;
  ingredients?: string;
  storageConditions?: string;
  pickupWindow?: string;
  neighborhood: string;
  approxLat: number;
  approxLng: number;
  status: DonationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DonationPrivateContact {
  donorId: string;
  exactAddress: string;
  exactLat: number;
  exactLng: number;
  contactPhone?: string;
  contactEmail?: string;
  authorizedUids: string[];
  updatedAt: string;
}

export interface FoodRequest {
  id: string;
  donationId: string;
  foodName?: string;
  donorId: string;
  donorName?: string;
  receiverId: string;
  receiverName?: string;
  requestedQuantity: number;
  requestedServings: number;
  unit?: string;
  notes?: string;
  status: RequestStatus;
  collectionMethod: CollectionMethod;
  pickupSlot?: string;
  volunteerId?: string;
  volunteerName?: string;
  handoverOtp?: string;
  qrToken?: string;
  destinationAddress?: string;
  destinationLat?: number;
  destinationLng?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Delivery {
  requestId: string;
  donationId: string;
  foodName?: string;
  donorId: string;
  receiverId: string;
  volunteerId: string;
  volunteerName?: string;
  status: DeliveryStatus;
  locationSharingActive: boolean;
  currentLat?: number;
  currentLng?: number;
  pickupAddress?: string;
  pickupLat?: number;
  pickupLng?: number;
  dropoffAddress?: string;
  dropoffLat?: number;
  dropoffLng?: number;
  updatedAt: string;
}

export interface RescueDrive {
  id: string;
  creatorId: string;
  ngoName: string;
  title: string;
  description?: string;
  category?: string;
  targetMeals: number;
  pledgedMeals: number;
  deadline?: string;
  status: 'Active' | 'Fulfilled' | 'Closed';
  createdAt: string;
  updatedAt: string;
}

export interface DrivePledge {
  id: string;
  donorId: string;
  donorName: string;
  meals: number;
  note?: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'request' | 'approval' | 'rejection' | 'volunteer' | 'delivery' | 'completion' | 'urgent' | 'general';
  relatedId?: string;
  read: boolean;
  createdAt: string;
}

export interface Review {
  id: string;
  authorId: string;
  authorName: string;
  authorRole?: string;
  donationId: string;
  targetUserId: string;
  rating: number;
  comment?: string;
  createdAt: string;
}

export type AppPage = 'home' | 'explore' | 'donate' | 'dashboard';

export const FOOD_CATEGORIES: FoodCategory[] = [
  'Cooked meals',
  'Fruits and vegetables',
  'Bakery items',
  'Packaged food',
  'Dairy products',
  'Grocery items',
  'Event surplus food',
];

export const GENERATED_IMAGES = {
  hero: '/src/assets/images/hero_foodloop_sharing_1797673697588.jpg',
  cookedMeals: '/src/assets/images/food_cooked_meals_1797673698268.jpg',
  bakeryItems: '/src/assets/images/food_bakery_items_1797673698335.jpg',
  freshProduce: '/src/assets/images/food_fresh_produce_1797673698114.jpg',
  eventSurplus: '/src/assets/images/food_event_surplus_1797673698485.jpg',
  dairyGroceries: '/src/assets/images/food_dairy_groceries_1797673698599.jpg',
} as const;

export function getCategoryDefaultImage(category: FoodCategory): string {
  switch (category) {
    case 'Cooked meals':
      return GENERATED_IMAGES.cookedMeals;
    case 'Bakery items':
      return GENERATED_IMAGES.bakeryItems;
    case 'Fruits and vegetables':
      return GENERATED_IMAGES.freshProduce;
    case 'Event surplus food':
      return GENERATED_IMAGES.eventSurplus;
    case 'Dairy products':
    case 'Grocery items':
    case 'Packaged food':
    default:
      return GENERATED_IMAGES.dairyGroceries;
  }
}

export interface SmartMatchResult {
  donationId: string;
  score: number;
  reason: string;
}
