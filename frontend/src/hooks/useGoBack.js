import { useLocation, useNavigate } from 'react-router-dom';

/** Goes to the previous page, or to `fallback` when this page was opened directly. */
export default function useGoBack(fallback) {
  const navigate = useNavigate();
  const { key } = useLocation();
  return () => (key === 'default' ? navigate(fallback) : navigate(-1));
}
