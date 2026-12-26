import { useAuth } from './useAuth';

const HELP_PATHS = { Admin: '/admin/help', Client: '/client/help' };

/** Where the help articles are for the current user's role. */
export default function useHelpPath() {
  const { user } = useAuth();
  return HELP_PATHS[user?.role] || '/help';
}
