import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';

const LoadingBar = () => {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const handleLoading = () => {
      setLoading(true);
    };
    const handleFinishedLoading = () => {
      setLoading(false);
    };
    router.events.on('routeChangeStart', handleLoading);
    router.events.on('routeChangeComplete', handleFinishedLoading);
    router.events.on('routeChangeError', handleFinishedLoading);

    return () => {
      router.events.off('routeChangeStart', handleLoading);
      router.events.off('routeChangeComplete', handleFinishedLoading);
      router.events.off('routeChangeError', handleFinishedLoading);
    };
  }, [router]);

  // Grows while loading, then fills the width and fades out
  return (
    <div
      className={`fixed left-0 top-0 z-50 h-[3px] bg-indigo-400 ${
        loading
          ? 'animate-loading-bar'
          : 'w-full opacity-0 transition-opacity duration-300 ease-out'
      }`}
    />
  );
};

export default LoadingBar;
