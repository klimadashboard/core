import IconBolt from '@tabler/icons-svelte-runes/icons/bolt';
import IconCar from '@tabler/icons-svelte-runes/icons/car';
import IconBuildingSkyscraper from '@tabler/icons-svelte-runes/icons/building-skyscraper';
import IconPackage from '@tabler/icons-svelte-runes/icons/package';
import IconToolsKitchen2 from '@tabler/icons-svelte-runes/icons/tools-kitchen-2';

/** Category icons, shared by universityEmissions and universityEmissionsBreakdown */
export const CATEGORY_ICONS: Record<string, any> = {
	energy: IconBolt,
	mobility: IconCar,
	construction: IconBuildingSkyscraper,
	materials: IconPackage,
	canteen: IconToolsKitchen2
};
