/**
 * Shared Button primitive (Shadcn-style variants and sizes) styled by Button.module.css. Used by the
 * theme toggle; most page buttons use their own CSS module classes.
 */
import { type ButtonHTMLAttributes, forwardRef } from 'react';
import styles from './Button.module.css';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'ghost' | 'outline' | 'secondary' | 'destructive';
  size?: 'default' | 'sm' | 'lg' | 'icon' | 'icon-sm';
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = '', variant = 'default', size = 'default', children, ...props }, ref) => {
    const variantClass = {
      default: styles.variantDefault,
      ghost: styles.variantGhost,
      outline: styles.variantOutline,
      secondary: styles.variantSecondary,
      destructive: styles.variantDestructive,
    }[variant];

    const sizeClass = {
      default: styles.sizeDefault,
      sm: styles.sizeSm,
      lg: styles.sizeLg,
      icon: styles.sizeIcon,
      'icon-sm': styles.sizeIconSm,
    }[size];

    const combinedClassName = [
      styles.button,
      variantClass,
      sizeClass,
      className,
    ].filter(Boolean).join(' ');

    return (
      <button ref={ref} className={combinedClassName} {...props}>
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
