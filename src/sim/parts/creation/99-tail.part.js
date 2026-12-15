    CSim.summary = (doc, analysis) => ({ land: analysis.landFrac, lakes: analysis.lakeN, countries: doc.countries.length, provinces: doc.provinces.length, cultures: doc.cultures.length, languages: doc.languages.length, religions: doc.religions.length, cities: doc.cities.length, roads: doc.roads.filter(r => r.kind === 'land').length, waterways: doc.roads.filter(r => r.kind === 'water').length });
    G.Creation = CSim;
})(typeof self !== 'undefined' ? self : this);
