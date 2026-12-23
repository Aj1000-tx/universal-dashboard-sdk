import type { DashboardData } from 'dashboard-sdk';

/**
 * Static mock data used only for Studio live preview.
 * Keys match the default widget bindings created by the editor store.
 * This data is never exported as part of DashboardConfig.
 */
export const DEFAULT_PREVIEW_DATA: DashboardData = {
  summary: {
    value: 1284,
  },
  categories: {
    labels: ['North', 'South', 'East', 'West'],
    values: [320, 240, 410, 314],
  },
  series: {
    labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    values: [120, 180, 160, 220, 260, 310],
  },
  breakdown: {
    labels: ['Approved', 'Pending', 'Rejected'],
    values: [62, 28, 10],
  },
  rows: [
    { name: 'Alpha', value: 42 },
    { name: 'Beta', value: 31 },
    { name: 'Gamma', value: 18 },
  ],
  scatter: {
    datasets: [
      {
        label: 'Group A',
        color: '#2563eb',
        points: [
          { x: 10, y: 20 },
          { x: 20, y: 35 },
          { x: 30, y: 28 },
          { x: 40, y: 45 },
        ],
      },
      {
        label: 'Group B',
        color: '#16a34a',
        points: [
          { x: 12, y: 18 },
          { x: 22, y: 30 },
          { x: 28, y: 40 },
          { x: 38, y: 33 },
        ],
      },
    ],
  },
  radar: {
    labels: ['Speed', 'Reliability', 'Comfort', 'Safety', 'Efficiency'],
    datasets: [
      { label: 'Current', color: '#2563eb', values: [80, 70, 65, 90, 75] },
      { label: 'Target', color: '#f59e0b', values: [90, 85, 80, 95, 88] },
    ],
  },
  heatmap: {
    rows: ['Mon', 'Tue', 'Wed'],
    columns: ['Morning', 'Afternoon', 'Evening'],
    values: [
      [5, 12, 8],
      [9, 14, 6],
      [7, 11, 10],
    ],
  },
  treemap: {
    items: [
      { group: 'Services', value: 540 },
      { group: 'Licenses', value: 320 },
      { group: 'Permits', value: 210 },
      { group: 'Other', value: 130 },
    ],
  },
  districtMap: {
    geoJson: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { id: 'D1', name: 'District 1' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
                [0, 0],
              ],
            ],
          },
        },
        {
          type: 'Feature',
          properties: { id: 'D2', name: 'District 2' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [1, 0],
                [2, 0],
                [2, 1],
                [1, 1],
                [1, 0],
              ],
            ],
          },
        },
      ],
    },
    values: {
      D1: 120,
      D2: 240,
    },
  },
};
