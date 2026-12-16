import './ErrorScreen.css'

function ErrorScreen() {
  return (
    <main className="error-screen" aria-labelledby="error-screen-title">
      <header className="error-screen__header">
        <a className="error-screen__brand" href="/">
          <img
            className="error-screen__logo"
            src="/yt-mindmap-icon.png"
            alt=""
            width={26}
            height={26}
            aria-hidden="true"
          />
          <span>yt-mindmap</span>
        </a>
      </header>

      <section className="error-screen__content">
        <svg
          className="error-screen__illustration"
          viewBox="0 0 360 190"
          fill="none"
          aria-hidden="true"
        >
          <path className="error-screen__branch" d="M66 142C105 142 122 131 143 111C164 91 169 73 188 63" />
          <path
            className="error-screen__branch error-screen__branch--faded"
            d="M65 142C49 142 38 142 25 142"
          />
          <path
            className="error-screen__branch error-screen__branch--broken"
            d="M211 50C231 39 252 30 277 30"
          />
          <circle className="error-screen__node error-screen__node--root" cx="65" cy="142" r="13" />
          <circle className="error-screen__node error-screen__node--branch" cx="190" cy="62" r="10" />
          <circle className="error-screen__node error-screen__node--alert" cx="293" cy="30" r="16" />
          <path className="error-screen__mark" d="M293 21v10m0 7v.5" />
          <circle className="error-screen__spark" cx="328" cy="61" r="3" />
          <circle className="error-screen__spark error-screen__spark--small" cx="263" cy="83" r="2" />
        </svg>

        <h1 id="error-screen-title">We couldn’t open this page</h1>
        <p className="error-screen__copy">
          Something went wrong while loading this page. Try again, or return to the homepage.
        </p>

        <div className="error-screen__actions">
          <button
            className="error-screen__primary"
            type="button"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
          <a className="error-screen__secondary" href="/">Go to homepage</a>
        </div>
      </section>
    </main>
  )
}

export default ErrorScreen
