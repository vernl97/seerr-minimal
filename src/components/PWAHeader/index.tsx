interface PWAHeaderProps {
  applicationTitle?: string;
}

const PWAHeader = ({ applicationTitle = 'Seerr' }: PWAHeaderProps) => {
  return (
    <>
      <link
        rel="apple-touch-icon"
        sizes="180x180"
        href="/apple-touch-icon.png"
      />
      <link
        rel="icon"
        type="image/png"
        sizes="32x32"
        href="/favicon-32x32.png"
      />
      <link
        rel="icon"
        type="image/png"
        sizes="16x16"
        href="/favicon-16x16.png"
      />
      <meta
        name="apple-mobile-web-app-status-bar-style"
        content="black-translucent"
      />
      <link
        rel="manifest"
        href="/site.webmanifest"
        crossOrigin="use-credentials"
      />
      <meta name="apple-mobile-web-app-title" content={applicationTitle} />
      <meta
        name="description"
        content="Request and Media Discovery Application"
      />
      <meta name="format-detection" content="telephone=no" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta
        name="theme-color"
        content="#f3f0ed"
        media="(prefers-color-scheme: light)"
      />
      <meta
        name="theme-color"
        content="#1d1a1f"
        media="(prefers-color-scheme: dark)"
      />
      <meta name="application-name" content={applicationTitle} />
    </>
  );
};

export default PWAHeader;
