(function () {
	'use strict';

	// Store all iframes by chartId for message handling
	var iframeMap = {};

	// Single global message listener for all embeds
	window.addEventListener('message', function (event) {
		if (!event.data || event.data.type !== 'klimadashboard-resize' || !event.data.chartId) return;
		var iframe = iframeMap[event.data.chartId];
		// Only the embed's own frame may resize it, not any other frame on the page
		if (!iframe || event.source !== iframe.contentWindow) return;
		var height = Number(event.data.height);
		if (height > 0 && height < 20000) iframe.style.height = height + 'px';
	});

	function init() {
		var scripts = document.querySelectorAll('script[data-chart]');

		scripts.forEach(function (script) {
			if (script.dataset.processed) return;
			script.dataset.processed = 'true';

			var chartId = script.dataset.chart;
			var targetId = script.dataset.target;

			if (!chartId || !targetId) return;

			var target = document.getElementById(targetId);
			if (!target) {
				console.warn('[Klimadashboard] Target element not found:', targetId);
				return;
			}

			var scriptSrc = script.src;
			var baseUrl = scriptSrc.substring(0, scriptSrc.lastIndexOf('/'));
			var embedUrl = baseUrl + '/embed/' + chartId + '?auto=true';

			// Forward all data-* attributes (except reserved ones) as URL parameters
			var reservedAttrs = ['chart', 'target', 'processed', 'title'];
			Object.keys(script.dataset).forEach(function (key) {
				if (reservedAttrs.indexOf(key) === -1 && script.dataset[key]) {
					embedUrl += '&' + encodeURIComponent(key) + '=' + encodeURIComponent(script.dataset[key]);
				}
			});

			var iframe = document.createElement('iframe');
			iframe.src = embedUrl;
			iframe.id = 'kd-iframe-' + chartId + '-' + Math.random().toString(36).slice(2, 6);
			// Accessible name of the frame (WCAG 4.1.2): data-title, else a generic one
			iframe.title = script.dataset.title || 'Klimadashboard-Grafik';
			iframe.style.cssText = 'width:100%;border:none;display:block;min-height:400px;';
			iframe.setAttribute('loading', 'lazy');
			iframe.setAttribute('allowfullscreen', '');

			// Store reference for message handling
			iframeMap[chartId] = iframe;

			target.appendChild(iframe);
		});
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
})();
