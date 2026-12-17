<script>
	import { getRegions } from '$lib/utils/regions';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import SearchPanel from '$lib/components/search/SearchPanel.svelte';

	/** Kept for existing call sites; the search always covers all types now. */
	export let showRegions = true;

	// Function to calculate the distance between two lat/lng points
	function haversineDistance(lat1, lng1, lat2, lng2) {
		const toRadians = (degrees) => (degrees * Math.PI) / 180;

		const R = 6371; // Radius of the Earth in km
		const dLat = toRadians(lat2 - lat1);
		const dLng = toRadians(lng2 - lng1);

		const a =
			Math.sin(dLat / 2) * Math.sin(dLat / 2) +
			Math.cos(toRadians(lat1)) *
				Math.cos(toRadians(lat2)) *
				Math.sin(dLng / 2) *
				Math.sin(dLng / 2);
		const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

		return R * c; // Distance in km
	}

	// Handle button click to find the closest region
	async function findClosestRegion() {
		// Check if the browser supports Geolocation
		if (!navigator.geolocation) {
			alert('Geolocation is not supported by your browser.');
			return;
		}

		// Get the user's current location
		navigator.geolocation.getCurrentPosition(
			async (position) => {
				const { latitude, longitude } = position.coords;

				try {
					const regions = await getRegions();

					// Parse regions and calculate distances
					let closestRegion = null;
					let minDistance = Infinity;

					regions
						.filter((region) => region.layer == 'municipality')
						.forEach((region) => {
							if (region.center) {
								const [regionLng, regionLat] = region.center.map((coord) =>
									parseFloat(coord.trim())
								);

								const distance = haversineDistance(latitude, longitude, regionLat, regionLng);

								if (distance < minDistance) {
									minDistance = distance;
									closestRegion = region;
								}
							}
						});

					if (closestRegion) {
						// Redirect to the closest region's page
						goto(`/regions/${closestRegion.id}`);
					} else {
						alert('No regions found.');
					}
				} catch (error) {
					console.error('Error finding the closest region:', error);
				}
			},
			(error) => {
				alert(
					'Wir konnten leider keinen Ort ermitteln. Bitte probiere es in einem anderen Netzwerk erneut oder verwende die Suchfunktion.'
				);
				console.error(error);
			}
		);
	}
</script>

<div class="relative">
	<div class="flex flex-wrap items-center gap-2">
		<div class="relative w-full">
			<SearchPanel
				variant="inline"
				lang={$page.data.language?.code ?? 'de'}
				placeholder={$page.data.translations.searchPlaceholder}
			/>
		</div>
		<button
			aria-label="Find location"
			class="button bg-green-500! cursor-pointer transition hover:bg-green-600!"
			on:click={findClosestRegion}
		>
			<svg
				xmlns="http://www.w3.org/2000/svg"
				width="24"
				height="24"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				class=""
			>
				<path stroke="none" d="M0 0h24v24H0z" fill="none" />
				<path d="M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" />
				<path d="M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0" />
				<path d="M12 2l0 2" />
				<path d="M12 20l0 2" />
				<path d="M20 12l2 0" />
				<path d="M2 12l2 0" />
			</svg>
			<span>Finde deine Region</span>
		</button>
		<p class="text-xs opacity-80 mt-1">Deine Koordinaten werden nicht gespeichert.</p>
	</div>
</div>
