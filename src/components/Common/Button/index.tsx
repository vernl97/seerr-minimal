import type { ForwardedRef, JSX } from 'react';
import React from 'react';
import { twMerge } from 'tailwind-merge';

export type ButtonType =
  | 'default'
  | 'primary'
  | 'danger'
  | 'warning'
  | 'success'
  | 'ghost';

// Helper type to override types (overrides onClick)
type MergeElementProps<
  T extends React.ElementType,
  P extends Record<string, unknown>,
> = Omit<React.ComponentProps<T>, keyof P> & P;

type ElementTypes = 'button' | 'a';

type Element<P extends ElementTypes = 'button'> = P extends 'a'
  ? HTMLAnchorElement
  : HTMLButtonElement;

type BaseProps<P> = {
  buttonType?: ButtonType;
  buttonSize?: 'default' | 'lg' | 'md' | 'sm';
  // Had to do declare this manually as typescript would assume e was of type any otherwise
  onClick?: (
    e: React.MouseEvent<P extends 'a' ? HTMLAnchorElement : HTMLButtonElement>
  ) => void;
};

type ButtonProps<P extends React.ElementType> = {
  as?: P;
} & MergeElementProps<P, BaseProps<P>>;

function Button<P extends ElementTypes = 'button'>(
  {
    buttonType = 'default',
    buttonSize = 'default',
    as,
    children,
    className,
    ...props
  }: ButtonProps<P>,
  ref?: React.Ref<Element<P>>
): JSX.Element {
  const buttonStyle = [
    'inline-flex items-center justify-center border leading-5 font-semibold rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 transition ease-in-out duration-150 cursor-pointer disabled:opacity-50 whitespace-nowrap',
  ];
  switch (buttonType) {
    case 'primary':
      buttonStyle.push(
        // Cream key with a darker edge below, like the server starter buttons
        'text-gray-900 border-transparent bg-gray-200 shadow-key hover:bg-gray-100 active:translate-y-0.5 active:shadow-key-pressed'
      );
      break;
    case 'danger':
      buttonStyle.push(
        'text-gray-900 border-transparent bg-purple-400 hover:bg-purple-300 active:bg-purple-400'
      );
      break;
    case 'warning':
      buttonStyle.push(
        'text-gray-900 border-transparent bg-orange-400 hover:bg-orange-500 active:bg-orange-400'
      );
      break;
    case 'success':
      buttonStyle.push(
        'text-gray-900 border-transparent bg-indigo-400 hover:bg-indigo-300 active:bg-indigo-400'
      );
      break;
    case 'ghost':
      buttonStyle.push(
        'text-gray-200 bg-transparent border-gray-600 hover:bg-gray-800 hover:border-gray-400'
      );
      break;
    default:
      buttonStyle.push(
        'text-gray-200 bg-transparent border-gray-200/70 hover:bg-gray-800 group-hover:bg-gray-800 active:bg-gray-700'
      );
  }

  switch (buttonSize) {
    case 'sm':
      buttonStyle.push('px-2.5 py-1.5 text-xs button-sm');
      break;
    case 'lg':
      buttonStyle.push('px-6 py-3 text-base button-lg');
      break;
    case 'md':
    default:
      buttonStyle.push('px-4 py-2 text-sm button-md');
  }

  buttonStyle.push(className ?? '');

  if (as === 'a') {
    return (
      <a
        className={twMerge(buttonStyle)}
        {...(props as React.ComponentProps<'a'>)}
        ref={ref as ForwardedRef<HTMLAnchorElement>}
      >
        <span className="flex items-center">{children}</span>
      </a>
    );
  } else {
    return (
      <button
        className={twMerge(buttonStyle)}
        {...(props as React.ComponentProps<'button'>)}
        ref={ref as ForwardedRef<HTMLButtonElement>}
      >
        <span className="flex items-center">{children}</span>
      </button>
    );
  }
}

export default React.forwardRef(Button) as typeof Button;
