import { model, Schema } from "mongoose";

export const notificationTypes = [
  "listing_approved",
  "listing_rejected",
  "application_approved",
  "application_rejected",
  "order_placed",
  "payment_confirmed",
  "order_shipped",
  "order_delivered",
  "order_cancelled",
  "refund_update"
] as const;
export type NotificationType = (typeof notificationTypes)[number];

const notificationSchema = new Schema(
  {
    userId: { type: String, required: true },
    type: { type: String, enum: notificationTypes, required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    link: { type: String, default: null, maxlength: 300 },
    isRead: { type: Boolean, default: false },
    relatedOrderId: { type: String, default: null },
    relatedListingId: { type: String, default: null },
    relatedApplicationId: { type: String, default: null }
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: true, collection: "notifications" }
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

export const NotificationModel = model("Notification", notificationSchema);
