const AUTH_API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api')
  .replace(/\/+$/, '');

export default function OAuthLinks() {
  return (
    <>
      <div className="auth-divider">Or continue with</div>
      <div className="auth-oauth-links">
        <a className="auth-oauth-link" href={`${AUTH_API_URL}/auth/google`}>
          Continue with Google
        </a>
        <a className="auth-oauth-link" href={`${AUTH_API_URL}/auth/facebook`}>
          Continue with Facebook
        </a>
      </div>
    </>
  );
}
