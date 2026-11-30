import { useEffect, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from './useAuth';

export default function AuthSuccess() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { acceptToken } = useAuth();
  const [error, setError] = useState('');

  useEffect(() => {
    const token = searchParams.get('token');
    if (!token) {
      navigate('/', { replace: true });
      return;
    }

    Promise.resolve().then(() => {
      acceptToken(token);
      navigate('/dashboard', { replace: true });
    }).catch((requestError) => {
      setError(requestError.message || 'Unable to complete sign-in.');
    });
  }, [acceptToken, navigate, searchParams]);

  if (error) {
    return (
      <main className="auth-page" role="alert">
        <div className="auth-content">
          <h1>Sign-in could not be completed</h1>
          <p>{error}</p>
          <Link className="auth-inline-link" to="/login">Return to login</Link>
        </div>
      </main>
    );
  }

  return <main className="auth-page" role="status">Completing sign-in...</main>;
}
