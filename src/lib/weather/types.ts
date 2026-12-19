export interface Station {
	id: string;
	name: string;
	latitude: number;
	longitude: number;
	/** Elevation in metres */
	height: number;
	state: string;
	/** Share of days with snow measurements, in % */
	snowCoverage: number;
	/** First day with measurements (YYYY-MM-DD) */
	start: string | null;
}

/** Compact, column-oriented daily data as served by /api/weather/stations/[id] */
export interface StationSeries {
	station: string;
	/** First date (YYYY-MM-DD); `offsets` count days from here */
	start: string;
	/** Day offsets per value; null when the days are contiguous (0, 1, 2, …) */
	offsets: number[] | null;
	tmin: Array<number | null>;
	tmax: Array<number | null>;
	tmean: Array<number | null>;
	/** Snow height in cm */
	snow: Array<number | null>;
}

/** One day of measurements, decoded on the client */
export interface DailyRow {
	/** YYYY-MM-DD */
	date: string;
	year: number;
	/** 1–12 */
	month: number;
	/** MM-DD, for "until this day of the year" comparisons */
	md: string;
	tmin: number | null;
	tmax: number | null;
	tmean: number | null;
	snow: number | null;
}
