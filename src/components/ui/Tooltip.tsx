'use client';

import React, { useState, useRef, useEffect, useId, useCallback } from 'react';
import { Info } from 'lucide-react';
import styles from './Tooltip.module.css';

interface TooltipProps {
  content: string;
  position?: 'top' | 'bottom' | 'left' | 'right';
  iconSize?: number;
}

export function Tooltip({ content, position = 'top', iconSize = 14 }: TooltipProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [resolvedPos, setResolvedPos] = useState<'top' | 'bottom' | 'left' | 'right'>(position);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const pointerTypeRef = useRef<string>('mouse');
  const tooltipId = useId();

  const updateSafePosition = useCallback(() => {
    if (!tooltipRef.current || typeof window === 'undefined') return;
    const rect = tooltipRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    let nextPos = position;
    if (position === 'right' && rect.right + 260 > vw) {
      nextPos = rect.left > 260 ? 'left' : 'bottom';
    } else if (position === 'left' && rect.left - 260 < 0) {
      nextPos = rect.right + 260 < vw ? 'right' : 'bottom';
    } else if ((position === 'top' || position === 'bottom') && vw < 640) {
      if (rect.left < 130 && rect.right + 250 < vw) {
        nextPos = 'right';
      } else if (vw - rect.right < 130 && rect.left > 250) {
        nextPos = 'left';
      }
    }
    setResolvedPos(nextPos);
  }, [position]);

  const showTooltip = useCallback(() => {
    updateSafePosition();
    setIsVisible(true);
  }, [updateSafePosition]);

  // Close tooltip on outside click or Escape
  useEffect(() => {
    if (!isVisible) return;

    function handleClickOutside(event: MouseEvent) {
      if (tooltipRef.current && !tooltipRef.current.contains(event.target as Node)) {
        setIsVisible(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsVisible(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isVisible]);

  return (
    <div
      className={styles.tooltipContainer}
      ref={tooltipRef}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') showTooltip();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setIsVisible(false);
      }}
    >
      <button
        type="button"
        className={styles.triggerBtn}
        aria-label={content}
        aria-describedby={isVisible ? tooltipId : undefined}
        onPointerDown={(e) => {
          pointerTypeRef.current = e.pointerType || 'mouse';
        }}
        onFocus={() => {
          if (pointerTypeRef.current !== 'touch') {
            showTooltip();
          }
        }}
        onBlur={() => {
          pointerTypeRef.current = 'mouse';
          setIsVisible(false);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (isVisible) {
            setIsVisible(false);
          } else {
            showTooltip();
          }
          pointerTypeRef.current = 'mouse';
        }}
      >
        <Info size={iconSize} className={styles.icon} />
      </button>

      {isVisible && (
        <div
          id={tooltipId}
          role="tooltip"
          className={`${styles.tooltip} ${styles[resolvedPos]}`}
        >
          {content}
        </div>
      )}
    </div>
  );
}
