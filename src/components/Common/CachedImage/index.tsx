import type { ImageLoader, ImageProps } from 'next/image';
import Image from 'next/image';

const imageLoader: ImageLoader = ({ src }) => src;

export type CachedImageProps = ImageProps & {
  src: string;
};

// Posters and avatars load straight from TMDB and Gravatar
const CachedImage = (props: CachedImageProps) => (
  <Image unoptimized loader={imageLoader} {...props} />
);

export default CachedImage;
