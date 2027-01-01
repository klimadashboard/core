// MapLibre's built-in control labels are English ("Map", "Zoom in", …). On German pages screen
// readers would read them with the wrong pronunciation (WCAG 3.1.2). Spread into the `locale`
// option of `new maplibregl.Map({ … })`; other languages keep MapLibre's English defaults.

const de: Record<string, string> = {
	'AttributionControl.ToggleAttribution': 'Quellenangaben ein-/ausblenden',
	'AttributionControl.MapFeedback': 'Feedback zur Karte',
	'FullscreenControl.Enter': 'Vollbild',
	'FullscreenControl.Exit': 'Vollbild beenden',
	'GeolocateControl.FindMyLocation': 'Meinen Standort finden',
	'GeolocateControl.LocationNotAvailable': 'Standort nicht verfügbar',
	'LogoControl.Title': 'MapLibre-Logo',
	'Map.Title': 'Karte',
	'Marker.Title': 'Kartenmarkierung',
	'NavigationControl.ResetBearing': 'Ziehen zum Drehen, Klicken richtet nach Norden aus',
	'NavigationControl.ZoomIn': 'Vergrößern',
	'NavigationControl.ZoomOut': 'Verkleinern',
	'Popup.Close': 'Popup schließen',
	'CooperativeGesturesHandler.WindowsHelpText': 'Strg + Scrollen zum Zoomen',
	'CooperativeGesturesHandler.MacHelpText': '⌘ + Scrollen zum Zoomen',
	'CooperativeGesturesHandler.MobileHelpText': 'Mit zwei Fingern verschieben'
};

/** MapLibre `locale` option for the page language (German by default) */
export function mapLocale(lang: string | null | undefined = 'de'): Record<string, string> {
	return !lang || lang.startsWith('de') ? de : {};
}

/**
 * Name the map canvas (MapLibre gives it role="region" and the generic "Karte"), so several maps
 * on one page are distinguishable landmarks (WCAG 1.3.1 / 4.1.2).
 */
export function labelMapCanvas(map: { getCanvas(): HTMLCanvasElement }, label: string): void {
	if (label) map.getCanvas().setAttribute('aria-label', label);
}
