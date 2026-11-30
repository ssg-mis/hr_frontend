import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getDefaultPagesForRole, ROLE_RESTRICTED_PAGES } from '../data/pagePermissions';

const useAuthStore = create(
  persist(
    (set, get) => {
      // Sync initial state directly with localStorage to prevent auth loss on reload
      let initialUser = null;
      let initialAuth = false;
      let isAdmin = false;
      let isHR = false;
      let isHOD = false;
      let isEmployeeOnly = false;
      let isCanteenManager = false;
      let isExternal = false;

      try {
        const userStr = localStorage.getItem('user');
        const token = localStorage.getItem('token');
        if (userStr && token) {
          initialUser = JSON.parse(userStr);
          initialAuth = true;
          
          const roles = (initialUser.roles || []).map(r => r.toLowerCase().replace(/[^a-z0-9]/g, ""));
          isAdmin = roles.includes('admin');
          isHR = roles.includes('hr');
          isHOD = roles.includes('hod');
          isCanteenManager = roles.includes('canteenmanager');
          isExternal = initialUser.userType === 'external';
          isEmployeeOnly = roles.includes('employee') &&
            !isHR &&
            !isHOD &&
            !isAdmin &&
            !isCanteenManager;
        }
      } catch (e) {
        console.error("Failed to load initial auth state from localStorage:", e);
      }

      return {
        isAuthenticated: initialAuth,
        user: initialUser,
        isAdmin,
        isHR,
        isHOD,
        isEmployeeOnly,
        isCanteenManager,
        // Logged in from external_users (not a company employee)
        isExternal,

        login: (userObj) => {
          const roles = (userObj?.roles || []).map(r => r.toLowerCase().replace(/[^a-z0-9]/g, ""));
          const isAdmin = roles.includes('admin');
          const isHR = roles.includes('hr');
          const isHOD = roles.includes('hod');
          const isCanteenManager = roles.includes('canteenmanager');
          const isEmployeeOnly = roles.includes('employee') &&
            !isHR &&
            !isHOD &&
            !isAdmin &&
            !isCanteenManager;

          // Normalize allowedPages
          const allowedPages = userObj?.allowedPages || userObj?.allowed_pages || [];
          const normalizedUser = { ...userObj, allowedPages, allowed_pages: allowedPages };

          set({
            isAuthenticated: true,
            user: normalizedUser,
            isAdmin,
            isHR,
            isHOD,
            isEmployeeOnly,
            isCanteenManager,
            isExternal: userObj?.userType === 'external',
          });
        },

        logout: () => {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          set({
            isAuthenticated: false,
            user: null,
            isAdmin: false,
            isHR: false,
            isHOD: false,
            isEmployeeOnly: false,
            isCanteenManager: false,
            isExternal: false,
          });
        },

        // ─── Role helpers ─────────────────────────────────────────────────────────

        /** Returns true if the current user has the given role */
        hasRole: (role) => {
          const user = get().user;
          const userRoles = (user?.roles || []).map(r => r.toLowerCase().replace(/[^a-z0-9]/g, ""));
          const targetRole = role.toLowerCase().replace(/[^a-z0-9]/g, "");
          return userRoles.includes(targetRole);
        },

        /** Returns true if the current user has access to the specified page path */
        hasPageAccess: (path) => {
          const state = get();
          if (!state.isAuthenticated || !state.user) return false;
          // Admin has access to all pages
          if (state.isAdmin) return true;

          const user = state.user;

          // Assigned admins/HODs (admin & HOD sheet) need the leave/OT pages whatever their login role;
          // the server re-checks every request/approval against the mapping.
          const scope = user.approvalScope;
          if ((path === '/leave-management' || path === '/overtime-management') && (scope?.adminOf > 0 || scope?.hodOf > 0)) {
            return true;
          }

          // Role-restricted pages (e.g. My Salary = HR only) ignore custom page toggles
          const restrictedTo = ROLE_RESTRICTED_PAGES[path];
          if (restrictedTo) {
            const userRoles = (user.roles || (user.role ? [user.role] : [])).map((r) => String(r).toLowerCase());
            if (!restrictedTo.some((r) => userRoles.includes(r.toLowerCase()))) return false;
          }

          const userAllowedPages = user.allowedPages || user.allowed_pages;

          // If custom allowedPages array is set on user record
          if (Array.isArray(userAllowedPages) && userAllowedPages.length > 0) {
            return userAllowedPages.includes(path);
          }

          // Fallback to role presets
          const role = user.role || (user.roles && user.roles[0]) || 'Employee';
          const defaultPages = getDefaultPagesForRole(role);
          return defaultPages.includes(path);
        },

        /** True when a department id is one the logged-in HOD heads (a HOD can head several) */
        isMyDepartment: (deptId) => {
          const user = get().user;
          if (!user || deptId == null) return false;
          const ids = user.departmentIds?.length ? user.departmentIds : [user.departmentId];
          return ids.filter((x) => x != null).map(String).includes(String(deptId));
        },

        setUserAllowedPages: (allowedPages) => {
          const currentUser = get().user;
          if (currentUser) {
            const updated = { ...currentUser, allowedPages, allowed_pages: allowedPages };
            try {
              localStorage.setItem('user', JSON.stringify(updated));
            } catch (e) {
              console.error('Failed to sync updated user to localStorage:', e);
            }
            set({ user: updated });
          }
        },
      };
    },
    {
      name: 'hr-fms-auth-storage',
    }
  )
);

export default useAuthStore;
