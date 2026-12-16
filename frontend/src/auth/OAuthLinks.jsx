import { API_BASE_URL } from '../api/apiConfig';

export default function OAuthLinks() {
  return (
    <>
      <div className="auth-divider">Or continue with</div>
      <div className="auth-oauth-links">
        <a className="auth-oauth-link" href={`${API_BASE_URL}/auth/google`}>
          Continue with Google
        </a>
        <a className="auth-oauth-link" href={`${API_BASE_URL}/auth/facebook`}>
          Continue with Facebook
        </a>
      </div>
    </>
  );
}
