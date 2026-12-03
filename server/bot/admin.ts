import { userManager } from '../auth/userManager.ts';

export const SUPER_ADMIN_EMAIL = 'affulnana112@gmail.com';

export interface AdminApprovalStatus {
  userId: string;
  email: string;
  status: 'pending' | 'approved' | 'rejected' | 'banned';
  role: 'admin' | 'user';
  canConnectWhatsApp: boolean;
  banReason?: string;
}

export const adminWorkflow = {
  isSuperAdmin(email: string | undefined | null): boolean {
    if (!email) return false;
    return email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
  },

  getUserApprovalStatus(userId: string): AdminApprovalStatus | null {
    const user = userManager.getUserById(userId);
    if (!user) return null;
    const isSuper = this.isSuperAdmin(user.email);
    const approved = isSuper || user.status === 'approved';

    return {
      userId: user.id,
      email: user.email,
      status: isSuper ? 'approved' : user.status,
      role: isSuper ? 'admin' : user.role,
      canConnectWhatsApp: approved,
      banReason: user.banReason,
    };
  },

  assertUserCanConnect(userId?: string | null): void {
    if (!userId) {
      // If legacy / single user mode without userId context, allow or check super admin
      return;
    }
    const info = this.getUserApprovalStatus(userId);
    if (!info) {
      throw new Error('User account not found. Please sign in again.');
    }
    if (info.status === 'banned') {
      throw new Error(
        `WhatsApp gateway connection blocked. Your account (${info.email}) has been *banned* by the administrator: ${info.banReason || 'Administrative security sanction'}.`
      );
    }
    if (!info.canConnectWhatsApp) {
      throw new Error(
        `WhatsApp gateway connection blocked. Your account (${info.email}) is currently *${info.status}*. Please wait for Marisel (Super Admin) to approve your registration in the Admin Panel.`
      );
    }
  },
};
