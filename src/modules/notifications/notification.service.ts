import { NotificationModel, type NotificationType } from "./notification.model.js";
import { ApiError } from "../../utils/api-error.js";

type NotificationInput = {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string | null;
  relatedOrderId?: string | null;
  relatedListingId?: string | null;
  relatedApplicationId?: string | null;
};

/** Creates a notification without ever breaking the caller's main flow. */
export async function notify(input: NotificationInput): Promise<void> {
  try {
    await NotificationModel.create({
      userId: String(input.userId),
      type: input.type,
      title: input.title.slice(0, 120),
      message: input.message.slice(0, 500),
      link: input.link ?? null,
      relatedOrderId: input.relatedOrderId ?? null,
      relatedListingId: input.relatedListingId ?? null,
      relatedApplicationId: input.relatedApplicationId ?? null
    });
  } catch {
    // Notification delivery must never fail the underlying business operation.
  }
}

export async function listForUser(userId: string, options: { page: number; limit: number; unreadOnly?: boolean }) {
  const filter: Record<string, unknown> = { userId: String(userId) };
  if (options.unreadOnly) filter.isRead = false;
  const [data, total, unreadCount] = await Promise.all([
    NotificationModel.find(filter).sort({ createdAt: -1 }).skip((options.page - 1) * options.limit).limit(options.limit).lean(),
    NotificationModel.countDocuments(filter),
    NotificationModel.countDocuments({ userId: String(userId), isRead: false })
  ]);
  return { data, meta: { page: options.page, limit: options.limit, total, totalPage: Math.ceil(total / options.limit), unreadCount } };
}

export async function unreadCount(userId: string) {
  const count = await NotificationModel.countDocuments({ userId: String(userId), isRead: false });
  return { count };
}

export async function markRead(userId: string, id: string) {
  const notification = await NotificationModel.findOneAndUpdate(
    { _id: id, userId: String(userId) },
    { $set: { isRead: true } },
    { new: true }
  ).lean();
  if (!notification) throw new ApiError(404, "Notification not found");
  return notification;
}

export async function markAllRead(userId: string) {
  const result = await NotificationModel.updateMany({ userId: String(userId), isRead: false }, { $set: { isRead: true } });
  return { updated: result.modifiedCount ?? 0 };
}
