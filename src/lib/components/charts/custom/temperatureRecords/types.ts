export interface RecordDay {
	rank: number;
	/** YYYY-MM-DD */
	date: string;
	year: number;
	value: number;
	/** Measured since RECENT_FROM */
	recent: boolean;
}
