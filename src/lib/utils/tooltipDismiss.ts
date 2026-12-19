// WCAG 1.4.13 (content on hover): hover tooltips must be dismissible without moving the pointer.
// Escape adds `kd-tooltips-hidden` to <html>, which hides every element with the class
// `kd-tooltip` (rule in app.css); the next pointer movement or touch shows them again.
// Mark the root element of a tooltip with `kd-tooltip` to opt in.

const HIDDEN_CLASS = 'kd-tooltips-hidden';

/** Install once (root layout); returns a cleanup function */
export function installTooltipDismiss(): () => void {
	const root = document.documentElement;

	const onKeydown = (e: KeyboardEvent) => {
		if (e.key === 'Escape') root.classList.add(HIDDEN_CLASS);
	};
	const onPointer = (e: PointerEvent) => {
		// Ignore the synthetic zero-distance moves some browsers send after a key press
		if (e.type === 'pointermove' && e.movementX === 0 && e.movementY === 0) return;
		root.classList.remove(HIDDEN_CLASS);
	};

	window.addEventListener('keydown', onKeydown);
	window.addEventListener('pointermove', onPointer, { passive: true });
	window.addEventListener('pointerdown', onPointer, { passive: true });

	return () => {
		window.removeEventListener('keydown', onKeydown);
		window.removeEventListener('pointermove', onPointer);
		window.removeEventListener('pointerdown', onPointer);
		root.classList.remove(HIDDEN_CLASS);
	};
}
