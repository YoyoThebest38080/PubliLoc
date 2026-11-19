'use client';

import React, {
  useRef,
  useState,
  useEffect,
  useCallback,
  useImperativeHandle,
  forwardRef,
} from 'react';
import { RotateCcw, PenTool, CheckCircle2 } from 'lucide-react';
import { Button } from './Button';

export interface SignatureCanvasRef {
  clear: () => void;
  isEmpty: () => boolean;
  toDataURL: (type?: string) => string;
  getStrokeCount: () => number;
  getPointCount: () => number;
}

export interface SignatureCanvasProps {
  onValidityChange?: (isValid: boolean) => void;
  onStrokeChange?: (hasStrokes: boolean) => void;
  disabled?: boolean;
  width?: number;
  height?: number;
  className?: string;
}

export const SignatureCanvas = forwardRef<SignatureCanvasRef, SignatureCanvasProps>(
  (
    {
      onValidityChange,
      onStrokeChange,
      disabled = false,
      width = 500,
      height = 180,
      className = '',
    },
    ref
  ) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const isDrawingRef = useRef<boolean>(false);
    const strokesCountRef = useRef<number>(0);
    const pointsCountRef = useRef<number>(0);
    const minXRef = useRef<number>(Infinity);
    const maxXRef = useRef<number>(-Infinity);
    const minYRef = useRef<number>(Infinity);
    const maxYRef = useRef<number>(-Infinity);

    const [hasStrokes, setHasStrokes] = useState<boolean>(false);
    const [isValidSignature, setIsValidSignature] = useState<boolean>(false);

    // Initialisation et adaptation haute résolution (Retina)
    const initCanvas = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.scale(dpr, dpr);

      // Fond blanc opaque pour garantir un rendu parfait à l'export PNG et impression PDF
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      // Style de tracé soigné (encre bleu foncé officiel)
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }, [width, height]);

    useEffect(() => {
      initCanvas();
    }, [initCanvas]);

    const checkValidity = useCallback(() => {
      const points = pointsCountRef.current;
      const strokes = strokesCountRef.current;
      const bbWidth = maxXRef.current - minXRef.current;
      const bbHeight = maxYRef.current - minYRef.current;

      // Un tracé est considéré valide s'il comporte au moins 10 points et une surface minimale
      const valid = strokes > 0 && points >= 8 && bbWidth >= 25 && bbHeight >= 10;
      setIsValidSignature(valid);
      onValidityChange?.(valid);
    }, [onValidityChange]);

    const clear = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(dpr, dpr);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      strokesCountRef.current = 0;
      pointsCountRef.current = 0;
      minXRef.current = Infinity;
      maxXRef.current = -Infinity;
      minYRef.current = Infinity;
      maxYRef.current = -Infinity;

      setHasStrokes(false);
      setIsValidSignature(false);
      onStrokeChange?.(false);
      onValidityChange?.(false);
    }, [width, height, onStrokeChange, onValidityChange]);

    useImperativeHandle(
      ref,
      () => ({
        clear,
        isEmpty: () => !hasStrokes || !isValidSignature,
        toDataURL: (type = 'image/png') => {
          const canvas = canvasRef.current;
          if (!canvas) return '';
          return canvas.toDataURL(type);
        },
        getStrokeCount: () => strokesCountRef.current,
        getPointCount: () => pointsCountRef.current,
      }),
      [clear, hasStrokes, isValidSignature]
    );

    const getCanvasCoordinates = (
      e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
    ): { x: number; y: number } | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();

      let clientX = 0;
      let clientY = 0;

      if ('touches' in e) {
        if (e.touches.length === 0) return null;
        clientX = e.touches[0].clientX;
        clientY = e.touches[0].clientY;
      } else {
        clientX = e.clientX;
        clientY = e.clientY;
      }

      // Calcul proportionnel à la taille interne affichée
      const scaleX = width / rect.width;
      const scaleY = height / rect.height;

      return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY,
      };
    };

    const startDrawing = (
      e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
    ) => {
      if (disabled) return;
      if ('button' in e && e.button !== 0) return; // Uniquement clic gauche

      const coords = getCanvasCoordinates(e);
      if (!coords) return;

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      isDrawingRef.current = true;
      strokesCountRef.current += 1;
      pointsCountRef.current += 1;

      minXRef.current = Math.min(minXRef.current, coords.x);
      maxXRef.current = Math.max(maxXRef.current, coords.x);
      minYRef.current = Math.min(minYRef.current, coords.y);
      maxYRef.current = Math.max(maxYRef.current, coords.y);

      ctx.beginPath();
      ctx.moveTo(coords.x, coords.y);

      setHasStrokes(true);
      onStrokeChange?.(true);
    };

    const draw = (
      e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
    ) => {
      if (!isDrawingRef.current || disabled) return;

      const coords = getCanvasCoordinates(e);
      if (!coords) return;

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      pointsCountRef.current += 1;
      minXRef.current = Math.min(minXRef.current, coords.x);
      maxXRef.current = Math.max(maxXRef.current, coords.x);
      minYRef.current = Math.min(minYRef.current, coords.y);
      maxYRef.current = Math.max(maxYRef.current, coords.y);

      ctx.lineTo(coords.x, coords.y);
      ctx.stroke();
    };

    const stopDrawing = () => {
      if (!isDrawingRef.current) return;
      isDrawingRef.current = false;
      checkValidity();
    };

    return (
      <div className={`space-y-2 ${className}`}>
        <div
          ref={containerRef}
          className="relative rounded-xl border border-slate-300 bg-white shadow-inner overflow-hidden focus-within:ring-2 focus-within:ring-amber-500/20"
        >
          <canvas
            ref={canvasRef}
            style={{
              width: '100%',
              height: `${height}px`,
              touchAction: 'none',
              cursor: disabled ? 'not-allowed' : 'crosshair',
            }}
            role="img"
            aria-label="Zone de dessin pour signature manuscrite"
            tabIndex={0}
            onMouseDown={startDrawing}
            onMouseMove={draw}
            onMouseUp={stopDrawing}
            onMouseLeave={stopDrawing}
            onTouchStart={e => {
              if (e.cancelable) e.preventDefault();
              startDrawing(e);
            }}
            onTouchMove={e => {
              if (e.cancelable) e.preventDefault();
              draw(e);
            }}
            onTouchEnd={e => {
              if (e.cancelable) e.preventDefault();
              stopDrawing();
            }}
            onTouchCancel={stopDrawing}
          />

          {/* Repère visuel : Ligne de signature */}
          <div className="pointer-events-none absolute bottom-9 left-6 right-6 flex items-center gap-2 border-b border-dashed border-slate-300 pb-1">
            <span className="text-xxs font-medium uppercase tracking-wider text-slate-400">
              Ligne de signature
            </span>
          </div>

          {/* Indication d'état ou invite au tracé */}
          {!hasStrokes && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-slate-400 gap-2">
              <PenTool className="w-4 h-4 opacity-50" />
              <span className="text-xs select-none">
                Dessinez votre signature ici avec votre souris ou votre doigt
              </span>
            </div>
          )}

          {/* Badge de validation visuelle */}
          {isValidSignature && (
            <div className="absolute top-2 right-2 flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xxs font-semibold shadow-xs">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Tracé capturé</span>
            </div>
          )}
        </div>

        {/* Barre d'outils du composant */}
        <div className="flex items-center justify-between text-xs text-slate-500 px-1">
          <span className="text-xxs text-slate-400">
            {hasStrokes
              ? isValidSignature
                ? 'Signature capturée avec succès.'
                : 'Tracé incomplet ou trop court.'
              : 'Zone tactile et souris active.'}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={clear}
            disabled={disabled || !hasStrokes}
            className="text-xs py-1 px-2.5 h-auto text-slate-600 hover:text-slate-800 cursor-pointer"
            aria-label="Effacer le tracé de signature"
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1" />
            Effacer
          </Button>
        </div>
      </div>
    );
  }
);

SignatureCanvas.displayName = 'SignatureCanvas';
