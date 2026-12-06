window.envConfig = {
    SUPABASE_URL: "https://wwapndvliynmdeejtryz.supabase.co",
    SUPABASE_KEY: "sb_publishable_h2mFkHzvYdG9YJxh83FrRQ_w2KkTCtb"
};

window.getSupabaseClient = function() {
    if (window.supabaseClient) return window.supabaseClient;
    if (!window.supabase || !window.envConfig?.SUPABASE_URL || !window.envConfig?.SUPABASE_KEY) {
        return null;
    }
    window.supabaseClient = window.supabase.createClient(window.envConfig.SUPABASE_URL, window.envConfig.SUPABASE_KEY);
    return window.supabaseClient;
};

document.addEventListener('DOMContentLoaded', () => {
    // Node BFS layer categorizations and styles
    function getNodeLayer(id) {
        if (id >= 1 && id <= 7) return { key: 'baseline', name: 'Baseline', color: '#3b82f6' };
        if (id === 8) return { key: 'l0', name: 'Layer 0 (Root)', color: '#ef4444' };
        if (id >= 9 && id <= 14) return { key: 'l1', name: 'Layer 1', color: '#f59e0b' };
        if (id >= 15 && id <= 22) return { key: 'l2', name: 'Layer 2', color: '#8b5cf6' };
        if (id >= 23 && id <= 33) return { key: 'l3', name: 'Layer 3', color: '#ec4899' };
        if (id >= 34 && id <= 50) return { key: 'l4', name: 'Layer 4', color: '#10b981' };
        return { key: 'unknown', name: 'Unknown', color: '#64748b' };
    }

    // --- THEME MANAGEMENT (DEFAULT: LIGHT, OPTIONAL: DARK) ---
    let themeRevision = 1;
    let chartDataRevision = 0;
    let lastTimelineData = null;

    const portraitMediaQuery = window.matchMedia('(max-aspect-ratio: 3/2)');
    const isPortraitMode = () => portraitMediaQuery.matches;
    const isTouchDevice = () => window.matchMedia('(hover: none)').matches || navigator.maxTouchPoints > 0;

    function getActiveTheme() {
        return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    }

    function getThemePalette() {
        const isDark = getActiveTheme() === 'dark';
        return {
            isDark,
            accent: isDark ? '#6B9BD2' : '#2563EB',
            amber: isDark ? '#F59E0B' : '#D97706',
            paperBg: 'rgba(0, 0, 0, 0)',
            plotBg: 'rgba(0, 0, 0, 0)',
            gridColor: isDark ? 'rgba(244, 244, 245, 0.07)' : 'rgba(15, 23, 42, 0.06)',
            lineColor: isDark ? '#3C3C44' : '#CBD5E1',
            zeroLineColor: isDark ? 'rgba(244, 244, 245, 0.12)' : 'rgba(15, 23, 42, 0.12)',
            textPrimary: isDark ? '#F4F4F5' : '#0F172A',
            textSecondary: isDark ? '#A1A1AA' : '#475569',
            textMuted: isDark ? '#71717A' : '#64748B',
            hoverBg: isDark ? '#1A1A1D' : '#FFFFFF',
            hoverBorder: isDark ? '#3C3C44' : '#CBD5E1',
            barLine: isDark ? 'rgba(244, 244, 245, 0.12)' : 'rgba(15, 23, 42, 0.10)',
            markerStroke: isDark ? '#121214' : '#FFFFFF',
            congestionFill: isDark ? 'rgba(245, 158, 11, 0.10)' : 'rgba(217, 119, 6, 0.08)',
            status: {
                macet: isDark ? '#F87171' : '#DC2626',
                padat: isDark ? '#FBBF24' : '#D97706',
                lancar: isDark ? '#34D399' : '#059669'
            }
        };
    }

    function getStatusStyle(status) {
        const p = getThemePalette();
        if (status === 'Macet Total') {
            return {
                hexCode: p.status.macet,
                alphaBg: p.isDark ? 'rgba(248, 113, 113, 0.08)' : 'rgba(220, 38, 38, 0.05)'
            };
        }
        if (status === 'Padat Merayap') {
            return {
                hexCode: p.status.padat,
                alphaBg: p.isDark ? 'rgba(251, 191, 36, 0.08)' : 'rgba(217, 119, 6, 0.05)'
            };
        }
        return {
            hexCode: p.status.lancar,
            alphaBg: p.isDark ? 'rgba(52, 211, 153, 0.06)' : 'rgba(5, 150, 105, 0.04)'
        };
    }

    // --- LEAFLET MAP INITIALIZATION (Theme-Aware Esri Gray Canvas) ---
    const map = L.map('traffic-map', {
        zoomControl: false,
        attributionControl: false
    }).setView([-6.1850, 106.8000], 12);

    const BASEMAP_URLS = {
        light: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        dark: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    };

    let activeTileLayer = L.tileLayer(BASEMAP_URLS[getActiveTheme()], {
        maxZoom: 16,
        attribution: 'Tiles &copy; Esri'
    }).addTo(map);

    // Marker vector group (Single unified color, NO connecting lines)
    const trafficVectorGroup = L.layerGroup().addTo(map);

    // Interactive state parameters
    let allRecords = [];
    let currentSearch = "";
    let activeStatusFilter = "all";
    let activeLayerFilter = "all";
    let isFirstLoad = true;
    const markerMap = new Map();

    // Ensure map adapts to container size
    setTimeout(() => { map.invalidateSize(); }, 300);
    window.addEventListener('resize', () => { map.invalidateSize(); });

    // Update global dashboard summary statistics
    function updateStats(records) {
        const total = records.length;
        let macet = 0;
        let padat = 0;
        let lancar = 0;
        let speedSum = 0;
        let speedCount = 0;

        records.forEach(r => {
            const log = r.jakarta_traffic_logs;
            const statusMap = {
                1: "Lancar Jaya",
                2: "Padat Merayap",
                3: "Macet Total"
            };
            const status = statusMap[log?.status] ?? 'Lancar Jaya';
            if (status === 'Macet Total') macet++;
            else if (status === 'Padat Merayap') padat++;
            else lancar++;

            if (log && typeof log.current_speed === 'number') {
                speedSum += log.current_speed;
                speedCount++;
            }
        });

        const avgSpeed = speedCount > 0 ? Math.round(speedSum / speedCount) : 0;

        const statTotal = document.getElementById('stat-total');
        const statMacet = document.getElementById('stat-macet');
        const statPadat = document.getElementById('stat-padat');
        const statLancar = document.getElementById('stat-lancar');
        const statSpeed = document.getElementById('stat-speed');

        if (statTotal) statTotal.innerText = total;
        if (statMacet) statMacet.innerText = macet;
        if (statPadat) statPadat.innerText = padat;
        if (statLancar) statLancar.innerText = lancar;
        if (statSpeed) statSpeed.innerText = `${avgSpeed} km/h`;
    }

    // Filter list and render sidebar cards
    function filterAndRenderList() {
        const container = document.getElementById('traffic-nodes-container');
        if (!container) return;
        container.innerHTML = '';

        const filtered = allRecords.filter(r => {
            // Search query filter (Node Name or ID)
            const matchesSearch = r.road_name.toLowerCase().includes(currentSearch) || String(r.id).includes(currentSearch);
            if (!matchesSearch) return false;

            // Status filter
            const log = r.jakarta_traffic_logs;
            const statusMap = {
                1: "Lancar Jaya",
                2: "Padat Merayap",
                3: "Macet Total"
            };
            const statusStr = statusMap[log?.status] ?? 'Lancar Jaya';
            let statusKey = 'lancar';
            if (statusStr === 'Macet Total') statusKey = 'macet';
            else if (statusStr === 'Padat Merayap') statusKey = 'padat';

            if (activeStatusFilter !== 'all' && statusKey !== activeStatusFilter) return false;

            // Layer filter
            const layerInfo = getNodeLayer(r.id);
            if (activeLayerFilter !== 'all' && layerInfo.key !== activeLayerFilter) return false;

            return true;
        });

        if (filtered.length === 0) {
            container.innerHTML = '<div class="loading-state">No matching nodes found.</div>';
            return;
        }

        filtered.forEach(node => {
            const log = node.jakarta_traffic_logs;
            const current_speed = log?.current_speed ?? 0;
            const congestion_percentage = log?.congestion_percentage ?? 0;
            
            const statusMap = {
                1: "Lancar Jaya",
                2: "Padat Merayap",
                3: "Macet Total"
            };
            const status = statusMap[log?.status] ?? 'Lancar Jaya';

            const { hexCode, alphaBg } = getStatusStyle(status);

            const layerInfo = getNodeLayer(node.id);

            const card = document.createElement('div');
            card.className = 'node-card';
            if (node.id === selectedRoadId) {
                card.classList.add('active');
            }
            card.id = `node-card-${node.id}`;
            card.style.background = alphaBg;
            card.style.border = `1px solid ${hexCode}20`;

            card.innerHTML = `
                <div class="node-card-active-indicator" style="background-color: ${hexCode}"></div>
                <div class="node-card-left">
                    <div class="node-card-title-row">
                        <span class="node-card-id-badge">#${node.id}</span>
                        <span class="node-card-name" title="${node.road_name}">${node.road_name}</span>
                    </div>
                    <div class="node-card-meta">
                        <span>Speed: <strong>${current_speed} km/h</strong></span>
                        <span>•</span>
                        <span class="node-card-layer-tag" style="background: ${layerInfo.color}15; color: ${layerInfo.color}; border: 1px solid ${layerInfo.color}25;">
                            ${layerInfo.name}
                        </span>
                    </div>
                </div>
                <div class="node-card-right">
                    <span class="node-card-status-badge" style="color: ${hexCode}">${status}</span>
                    <span class="node-card-pct">Index: ${congestion_percentage}%</span>
                </div>
            `;

            // Clicking a card focuses graphs on this road (or deselects if already focused)
            card.addEventListener('click', () => {
                if (selectedRoadId === node.id) {
                    deselectRoadFocus();
                    return;
                }

                setRoadFocus(node.id, node.road_name);

                if (node.coordinate && Array.isArray(node.coordinate) && node.coordinate.length === 2) {
                    map.flyTo(node.coordinate, 15, { animate: true, duration: 0.8 });
                    
                    const markerObj = markerMap.get(node.id);
                    if (markerObj) {
                        setTimeout(() => {
                            markerObj.marker.openPopup();
                        }, 400);
                    }
                }
            });

            container.appendChild(card);
        });
    }

    // Fetch and render traffic data pipeline
    async function fetchAndRenderTraffic() {
        try {
            const client = window.getSupabaseClient();
            if (!client) throw new Error("Supabase initialization failed.");

            // 1. Fetch coordinate records
            const { data: coords, error: coordsError } = await client
                .from('jakarta_traffic_coords')
                .select('id, road_name, coordinate, recent_log_id');

            if (coordsError) {
                console.error("Error fetching coordinates:", coordsError);
                return;
            }

            if (!coords || coords.length === 0) {
                const panel = document.getElementById('traffic-nodes-container');
                if (panel) panel.innerHTML = '<div class="loading-state">Zero dataset entries extracted.</div>';
                trafficVectorGroup.clearLayers();
                return;
            }

            // 2. Fetch logs matching coordinate recent_log_ids
            const recentLogIds = coords
                .map(c => c.recent_log_id)
                .filter(id => id !== null && id !== undefined);

            let logs = [];
            if (recentLogIds.length > 0) {
                const { data: logsData, error: logsError } = await client
                    .from('jakarta_traffic_logs')
                    .select('id, road_id, current_speed, free_flow_speed, congestion_percentage, status, fetched_at')
                    .in('id', recentLogIds);

                if (logsError) {
                    console.error("Error fetching logs:", logsError);
                    return;
                }
                logs = logsData || [];
            }

            const logsMap = new Map(logs.map(l => [String(l.id), l]));

            // 3. Assemble and sort records numerically by node ID
            allRecords = coords.map(coord => {
                const log = coord.recent_log_id ? logsMap.get(String(coord.recent_log_id)) : null;
                return {
                    id: coord.id,
                    road_name: coord.road_name,
                    coordinate: coord.coordinate,
                    jakarta_traffic_logs: log
                };
            });

            allRecords.sort((x, y) => x.id - y.id);

            trafficVectorGroup.clearLayers();
            markerMap.clear();

            let latestFetchedAt = null;

            // 4. Render map elements: markers and reachability bubbles (NO connecting lines)
            allRecords.forEach(coordNode => {
                const log = coordNode.jakarta_traffic_logs;
                const current_speed = log?.current_speed ?? 0;
                const congestion_percentage = log?.congestion_percentage ?? 0;
                
                const statusMap = {
                    1: "Lancar Jaya",
                    2: "Padat Merayap",
                    3: "Macet Total"
                };
                const status = statusMap[log?.status] ?? 'Lancar Jaya';
                const fetched_at = log?.fetched_at;

                if (fetched_at) {
                    const nodeDate = new Date(fetched_at);
                    if (!latestFetchedAt || nodeDate > latestFetchedAt) {
                        latestFetchedAt = nodeDate;
                    }
                }

                const { hexCode } = getStatusStyle(status);

                if (coordNode.coordinate && Array.isArray(coordNode.coordinate) && coordNode.coordinate.length === 2) {
                    const targetPoint = coordNode.coordinate;
                    const operationalRadius = 500; 

                    // Reachability bubble (500m radius) - colored by traffic condition
                    const areaBubble = L.circle(targetPoint, {
                        radius: operationalRadius,
                        color: hexCode,
                        fillColor: hexCode,
                        fillOpacity: 0.1,
                        weight: 1.2,
                        dashArray: '3, 5'
                    });

                    const layerInfo = getNodeLayer(coordNode.id);

                    // Core center anchor dot - colored directly by traffic status
                    const centerDot = L.circleMarker(targetPoint, {
                        radius: 6,
                        fillColor: hexCode,
                        color: getThemePalette().markerStroke,
                        weight: 1.5,
                        fillOpacity: 1
                    });

                    // Quick hover tooltip (desktop/pointer only to avoid sticky tooltips on touch)
                    if (!isTouchDevice()) {
                        centerDot.bindTooltip(`#${coordNode.id} ${coordNode.road_name}`, {
                            direction: 'top',
                            offset: [0, -8],
                            className: 'custom-node-tooltip'
                        });
                    }

                    const popupContent = `
                        <div class="popup-card">
                            <span class="popup-layer" style="color:${layerInfo.color};">Node #${coordNode.id} &bull; ${layerInfo.name}</span>
                            <strong class="popup-title">${coordNode.road_name}</strong>
                            <div class="popup-metrics">
                                <div>Status: <strong style="color: ${hexCode};">${status}</strong></div>
                                <div>Speed: <strong class="popup-metric-val">${current_speed} km/h</strong></div>
                                <div>Congestion Index: <strong class="popup-metric-val">${congestion_percentage}%</strong></div>
                            </div>
                        </div>
                    `;

                    const popupOpts = { maxWidth: isPortraitMode() ? 220 : 300 };
                    areaBubble.bindPopup(popupContent, popupOpts);
                    centerDot.bindPopup(popupContent, popupOpts);

                    // Mouse hover visual feedback
                    areaBubble.on('mouseover', function () { this.setStyle({ fillOpacity: 0.28, weight: 2.2 }); });
                    areaBubble.on('mouseout', function () {
                        const isFocused = selectedRoadId !== 0 && coordNode.id === selectedRoadId;
                        this.setStyle({
                            fillOpacity: isFocused ? 0.24 : 0.1,
                            weight: isFocused ? 2.2 : 1.2
                        });
                    });

                    // Clicking marker focuses graphs on this road (or deselects if already focused)
                    const handleMarkerClick = (e) => {
                        if (e) L.DomEvent.stopPropagation(e);
                        if (selectedRoadId === coordNode.id) {
                            deselectRoadFocus();
                            setTimeout(() => { map.closePopup(); }, 0);
                            return;
                        }
                        map.flyTo(targetPoint, 15, { animate: true, duration: 0.8 });
                        setRoadFocus(coordNode.id, coordNode.road_name, { scrollCardIntoView: true });
                    };

                    areaBubble.on('click', handleMarkerClick);
                    centerDot.on('click', handleMarkerClick);

                    trafficVectorGroup.addLayer(areaBubble);
                    trafficVectorGroup.addLayer(centerDot);

                    markerMap.set(coordNode.id, { marker: centerDot, bubble: areaBubble, hexCode, status });
                }
            });

            // 5. Adjust map view bounding dynamically on initial load
            if (isFirstLoad && allRecords.length > 0) {
                const validCoords = allRecords
                    .filter(r => r.coordinate && Array.isArray(r.coordinate) && r.coordinate.length === 2)
                    .map(r => r.coordinate);
                if (validCoords.length > 0) {
                    map.fitBounds(L.latLngBounds(validCoords), { padding: [40, 40] });
                    isFirstLoad = false;
                }
            }

            // Update stats & sidebar
            updateStats(allRecords);
            filterAndRenderList();
            syncFocusedMarkerStyles();

            const clock = latestFetchedAt ? latestFetchedAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : 'N/A';
            const updateTag = document.getElementById('last-update-tag');
            if (updateTag) updateTag.innerText = `UPDATED AT ${clock} WIB`;

        } catch (problem) {
            console.error("Pipeline render execution error: ", problem);
        }
    }

    // Set up search and filter event listeners
    const searchInput = document.getElementById('node-search');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            currentSearch = e.target.value.toLowerCase().trim();
            filterAndRenderList();
        });
    }

    const statusBtns = document.querySelectorAll('#status-filters .filter-btn');
    statusBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            statusBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeStatusFilter = btn.getAttribute('data-status');
            filterAndRenderList();
        });
    });

    const layerBtns = document.querySelectorAll('#layer-filters .filter-btn');
    layerBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            layerBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeLayerFilter = btn.getAttribute('data-layer');
            filterAndRenderList();
        });
    });

    // Initial load execution
    fetchAndRenderTraffic();

    // Subscribe to Supabase Postgres Realtime Updates
    const client = window.getSupabaseClient();
    if (client) {
        client
            .channel('jakarta_traffic_realtime_channel')
            .on('postgres_changes', 
                { event: '*', schema: 'public', table: 'jakarta_traffic_coords' }, 
                () => { fetchAndRenderTraffic(); }
            )
            .on('postgres_changes', 
                { event: '*', schema: 'public', table: 'jakarta_traffic_logs' }, 
                () => { fetchAndRenderTraffic(); }
            )
            .subscribe();
    }

    // --- PLOTLY ANALYTICS CHARTS INTEGRATION ---
    const PAD2 = n => String(n).padStart(2, '0');
    const DAYS = ['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
    const DAY_LABELS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
    const MONTH_LABELS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

    // Cohesive 50-color chromatic palette mapped consistently across all graphs
    const COLOR_PALETTE = [
        '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16',
        '#10b981', '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1',
        '#8b5cf6', '#a855f7', '#d946ef', '#ec4899', '#f43f5e',
        '#dc2626', '#ea580c', '#d97706', '#ca8a04', '#65a30d',
        '#059669', '#0891b2', '#0284c7', '#2563eb', '#4f46e5',
        '#7c3aed', '#9333ea', '#c026d3', '#db2777', '#e11d48',
        '#b91c1c', '#c2410c', '#b45309', '#a16207', '#4d7c0f',
        '#047857', '#0e7490', '#0369a1', '#1d4ed8', '#4338ca',
        '#6d28d9', '#7e22ce', '#a21caf', '#be185d', '#be123c',
        '#991b1b', '#9a3412', '#92400e', '#854d0e', '#3f6212'
    ];

    function getRoadColor(roadId, alpha = 1) {
        const hex = COLOR_PALETTE[(Math.max(0, roadId - 1)) % COLOR_PALETTE.length];
        if (alpha >= 1) return hex;
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    let aggregatesCache = null;
    let activeGranularity = "quarter_hour";
    let selectedRoadId = 0; // 0 = All Roads

    // Historical Timeline State
    let timelineResolution = "15min";
    let timelineRange = "7d"; // Default zoom preset for 15-min resolution
    let timelineRoad = "ALL";
    let currentTimelineXVals = [];
    let latestTimelineRequestId = 0;

    const roadFocusPill = document.getElementById("road-focus-pill");
    const roadFocusText = document.getElementById("road-focus-text");
    const roadFocusClearBtn = document.getElementById("road-focus-clear-btn");
    const sidebarDeselectBtn = document.getElementById("sidebar-deselect-btn");

    function syncFocusedMarkerStyles() {
        const p = getThemePalette();
        markerMap.forEach((entry, id) => {
            if (entry.status) {
                entry.hexCode = getStatusStyle(entry.status).hexCode;
            }
            const isFocused = selectedRoadId !== 0 && id === selectedRoadId;
            if (isFocused) {
                entry.bubble.setStyle({
                    color: p.accent,
                    fillColor: entry.hexCode,
                    fillOpacity: 0.24,
                    weight: 2.2,
                    dashArray: null
                });
                entry.marker.setStyle({
                    radius: 8,
                    color: p.accent,
                    weight: 2.5,
                    fillColor: entry.hexCode,
                    fillOpacity: 1
                });
                entry.bubble.bringToFront();
                entry.marker.bringToFront();
            } else {
                entry.bubble.setStyle({
                    color: entry.hexCode,
                    fillColor: entry.hexCode,
                    fillOpacity: 0.1,
                    weight: 1.2,
                    dashArray: '3, 5'
                });
                entry.marker.setStyle({
                    radius: 6,
                    color: p.markerStroke,
                    weight: 1.5,
                    fillColor: entry.hexCode,
                    fillOpacity: 1
                });
            }
        });
    }

    function updateRoadFocusUI(roadId, roadName) {
        const isFocused = roadId !== 0 && Boolean(roadName);
        if (roadFocusPill) {
            roadFocusPill.classList.toggle("is-focused", isFocused);
        }
        if (roadFocusText) {
            roadFocusText.textContent = isFocused
                ? `Focus: #${roadId} ${roadName}`
                : "All Roads (Corridor Avg)";
            roadFocusText.title = isFocused
                ? `#${roadId} ${roadName}`
                : "All Roads (Corridor Average)";
        }
        if (roadFocusClearBtn) {
            roadFocusClearBtn.hidden = !isFocused;
        }
        if (sidebarDeselectBtn) {
            sidebarDeselectBtn.disabled = !isFocused;
            sidebarDeselectBtn.classList.toggle("is-active", isFocused);
            sidebarDeselectBtn.textContent = isFocused ? "Deselect" : "All Roads";
        }
        if (roadSelect) {
            roadSelect.value = String(roadId);
        }
        const timelineRoadSelect = document.getElementById("timeline-road-select");
        if (timelineRoadSelect) {
            timelineRoadSelect.value = isFocused ? roadName : "ALL";
        }

        document.querySelectorAll('.node-card').forEach(c => c.classList.remove('active'));
        if (isFocused) {
            const activeCard = document.getElementById(`node-card-${roadId}`);
            if (activeCard) activeCard.classList.add('active');
        }
    }

    function setRoadFocus(roadId, roadName = null, options = {}) {
        const { scrollCardIntoView = false } = options;
        const normalizedId = Number(roadId) || 0;
        const resolvedName = normalizedId === 0
            ? null
            : (roadName || allRecords.find(r => r.id === normalizedId)?.road_name || aggregatesCache?.find(r => r.road_id === normalizedId)?.road_name || null);

        selectedRoadId = resolvedName ? normalizedId : 0;
        timelineRoad = resolvedName || "ALL";

        updateRoadFocusUI(selectedRoadId, resolvedName);
        syncFocusedMarkerStyles();

        if (scrollCardIntoView && selectedRoadId !== 0) {
            const card = document.getElementById(`node-card-${selectedRoadId}`);
            if (card) {
                card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        }

        renderChart();
        renderContributorsChart();
        fetchHistoricalTimeline();
    }

    function deselectRoadFocus() {
        if (selectedRoadId === 0 && timelineRoad === "ALL") return;
        map.closePopup();
        setRoadFocus(0, null);
    }

    roadFocusPill?.addEventListener("click", (e) => {
        e.stopPropagation();
    });

    roadFocusClearBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        deselectRoadFocus();
    });

    sidebarDeselectBtn?.addEventListener("click", () => {
        deselectRoadFocus();
    });

    map.on("click", () => {
        if (selectedRoadId !== 0) {
            deselectRoadFocus();
        }
    });

    const chartDiv = document.getElementById("plotly-chart");
    const contributorsChartDiv = document.getElementById("contributors-plotly-chart");
    const chartLoading = document.getElementById("chart-loading");
    const contributorsLoading = document.getElementById("contributors-chart-loading");
    const roadSelect = document.getElementById("road-select");
    const granularitySelect = document.getElementById("aggregate-granularity-select");

    // --- Fetch aggregates from Supabase view ---
    async function fetchTrafficAggregates() {
        try {
            const client = window.getSupabaseClient();
            if (!client) throw new Error("Supabase not ready");

            const { data, error } = await client
                .from('traffic_aggregates')
                .select('*');

            if (error) throw error;
            aggregatesCache = data || [];

            // Populate road selector
            populateRoadSelector(aggregatesCache);
            populateTimelineRoadSelector(aggregatesCache);
            return aggregatesCache;
        } catch (err) {
            console.error("Error fetching traffic_aggregates:", err.message, err.details, err);
            if (chartLoading) {
                chartLoading.textContent = `Failed to load analytics: ${err.message || 'Unauthorized (401)'}`;
                chartLoading.classList.remove("hidden");
            }
            return [];
        }
    }

    function populateRoadSelector(data) {
        if (!roadSelect) return;
        roadSelect.innerHTML = '';

        const allRoadsOpt = document.createElement('option');
        allRoadsOpt.value = '0';
        allRoadsOpt.textContent = 'All Roads (Average)';
        roadSelect.appendChild(allRoadsOpt);

        data
            .filter(r => r.road_id !== 0)
            .sort((a, b) => a.road_id - b.road_id)
            .forEach(r => {
                const opt = document.createElement('option');
                opt.value = String(r.road_id);
                opt.textContent = `#${r.road_id} - ${r.road_name}`;
                roadSelect.appendChild(opt);
            });

        roadSelect.value = String(selectedRoadId);
    }

    function populateTimelineRoadSelector(data) {
        const timelineRoadSelect = document.getElementById("timeline-road-select");
        if (!timelineRoadSelect) return;
        timelineRoadSelect.innerHTML = '';

        const allRoadsOpt = document.createElement('option');
        allRoadsOpt.value = 'ALL';
        allRoadsOpt.textContent = 'All Roads (Corridor Average)';
        timelineRoadSelect.appendChild(allRoadsOpt);

        data
            .filter(r => r.road_id !== 0 && r.road_name)
            .sort((a, b) => a.road_id - b.road_id)
            .forEach(r => {
                const opt = document.createElement('option');
                opt.value = r.road_name;
                opt.textContent = `#${r.road_id} - ${r.road_name}`;
                timelineRoadSelect.appendChild(opt);
            });

        timelineRoadSelect.value = timelineRoad;
    }

    // --- Extract data series by granularity ---
    function extractSeries(roadData, granularity, metric) {
        const labels = [];
        const values = [];

        if (!roadData) return { labels, values };

        switch (granularity) {
            case 'quarter_hour':
                for (let h = 0; h < 24; h++) {
                    for (const m of [0, 15, 30, 45]) {
                        const tag = `${PAD2(h)}_${PAD2(m)}`;
                        labels.push(`${PAD2(h)}:${PAD2(m)}`);
                        values.push(roadData[`avg_${metric}_${tag}_per_day`] ?? null);
                    }
                }
                break;
            case 'hour':
                for (let h = 0; h < 24; h++) {
                    const tag = PAD2(h);
                    labels.push(`${tag}:00`);
                    values.push(roadData[`avg_${metric}_${tag}_per_day_hourly`] ?? null);
                }
                break;
            case 'day':
                DAYS.forEach((d, i) => {
                    labels.push(DAY_LABELS[i]);
                    values.push(roadData[`avg_${metric}_${d}_per_week`] ?? null);
                });
                break;
            case 'date':
                for (let d = 1; d <= 31; d++) {
                    labels.push(String(d));
                    values.push(roadData[`avg_${metric}_${d}_per_month`] ?? null);
                }
                break;
            case 'month':
                MONTHS.forEach((m, i) => {
                    labels.push(MONTH_LABELS[i]);
                    values.push(roadData[`avg_${metric}_${m}_per_year`] ?? null);
                });
                break;
        }
        return { labels, values };
    }

    // --- Plotly theme-aware layout with Dual Axis (Speed on Left, Congestion on Right) ---
    function basePlotlyDualAxisLayout(xTitle) {
        const p = getThemePalette();
        const portrait = isPortraitMode();
        const baseFont = portrait ? 8.5 : 10;
        const tickFont = portrait ? 7.5 : 9;
        const hoverFont = portrait ? 9.5 : 11;
        return {
            paper_bgcolor: p.paperBg,
            plot_bgcolor: p.plotBg,
            font: { family: 'Inter, sans-serif', size: baseFont, color: p.textSecondary },
            xaxis: {
                gridcolor: p.gridColor,
                linecolor: p.lineColor,
                tickfont: { size: tickFont, color: p.textSecondary },
                tickangle: -20
            },
            yaxis: {
                title: { text: 'Speed (km/h)', font: { size: baseFont, color: p.accent, family: 'Inter, sans-serif' } },
                gridcolor: p.gridColor,
                linecolor: p.lineColor,
                tickfont: { size: tickFont, color: p.accent, family: 'Inter, sans-serif' },
                rangemode: 'tozero',
                zerolinecolor: p.zeroLineColor
            },
            yaxis2: {
                title: { text: 'Congestion (%)', font: { size: baseFont, color: p.amber, family: 'Inter, sans-serif' } },
                tickfont: { size: tickFont, color: p.amber, family: 'Inter, sans-serif' },
                showgrid: false,
                overlaying: 'y',
                side: 'right',
                range: [0, 100],
                zeroline: false,
                linecolor: p.lineColor
            },
            margin: portrait ? { l: 38, r: 38, t: 26, b: 22 } : { l: 44, r: 44, t: 8, b: 24 },
            showlegend: portrait,
            legend: portrait ? {
                orientation: 'h',
                x: 0.5,
                xanchor: 'center',
                y: 1.02,
                yanchor: 'bottom',
                bgcolor: 'rgba(0,0,0,0)',
                font: { size: 8, color: p.textSecondary, family: 'Inter, sans-serif' },
                itemwidth: 20
            } : undefined,
            hovermode: 'x unified',
            hoverlabel: {
                bgcolor: p.hoverBg,
                bordercolor: p.hoverBorder,
                font: { family: 'Inter, sans-serif', size: hoverFont, color: p.textPrimary }
            },
            autosize: true
        };
    }

    const PLOTLY_CONFIG = {
        responsive: true,
        displaylogo: false,
        modeBarButtonsToRemove: ['lasso2d', 'select2d']
    };

    // --- Granularity label mapping ---
    function granularityLabel(g) {
        const map = {
            quarter_hour: 'per 15-Minute Interval',
            hour: 'Hourly',
            day: 'per Day of Week',
            date: 'per Day of Month',
            month: 'Monthly'
        };
        return map[g] || g;
    }

    function xAxisLabel(g) {
        const map = {
            quarter_hour: 'Time of Day (15-min)',
            hour: 'Hour of Day',
            day: 'Day of Week',
            date: 'Day of Month',
            month: 'Month'
        };
        return map[g] || '';
    }

    // --- Render Aggregate & Contributors charts ---
    function renderChart() {
        if (!aggregatesCache || aggregatesCache.length === 0) return;

        const roadData = aggregatesCache.find(r => r.road_id === selectedRoadId);
        if (!roadData && selectedRoadId !== 0) {
            if (chartLoading) {
                chartLoading.textContent = "No aggregate telemetry found for this road.";
                chartLoading.classList.remove("hidden");
            }
            if (chartDiv && window.Plotly) {
                Plotly.purge(chartDiv);
            }
            return;
        }

        if (chartLoading) chartLoading.classList.add("hidden");

        const roadLabel = selectedRoadId === 0
            ? 'All Roads (Corridor Average)'
            : `#${roadData.road_id} ${roadData.road_name}`;

        if (chartDiv) {
            renderTrafficDualAxisChart(roadData, roadLabel);
        }

        setTimeout(() => {
            if (chartDiv && window.Plotly) {
                Plotly.Plots.resize(chartDiv);
            }
        }, 60);
    }

    function renderTrafficDualAxisChart(roadData, roadLabel) {
        const isAllRoads = selectedRoadId === 0;
        const allRoadsData = aggregatesCache.find(r => r.road_id === 0);
        const targetData = isAllRoads ? allRoadsData : roadData;
        if (!targetData) return;

        const traces = [];

        const currentSeries = extractSeries(targetData, activeGranularity, 'current_speed');
        const freeFlowSeries = extractSeries(targetData, activeGranularity, 'free_flow_speed');
        const congestionSeries = extractSeries(targetData, activeGranularity, 'congestion');

        const p = getThemePalette();
        const portrait = isPortraitMode();

        // Trace 1: Current Speed (Left Y-Axis, Primary Accent)
        traces.push({
            name: portrait ? 'Current Speed' : (isAllRoads ? 'Current Speed (Corridor Avg)' : `Current Speed (#${targetData.road_id})`),
            x: currentSeries.labels,
            y: currentSeries.values,
            type: 'scatter',
            mode: 'lines+markers',
            line: { color: p.accent, width: 2.8 },
            marker: { size: 5, color: p.accent },
            yaxis: 'y',
            hovertemplate: 'Speed: %{y:.1f} km/h<extra></extra>'
        });

        // Trace 2: Free Flow Speed Baseline (Left Y-Axis, Dashed Muted Slate)
        traces.push({
            name: portrait ? 'Free Flow' : (isAllRoads ? 'Free Flow (Corridor Avg)' : 'Free Flow Speed'),
            x: freeFlowSeries.labels,
            y: freeFlowSeries.values,
            type: 'scatter',
            mode: 'lines',
            line: { color: p.textMuted, width: 1.8, dash: 'dot' },
            yaxis: 'y',
            hovertemplate: 'Free Flow: %{y:.1f} km/h<extra></extra>'
        });

        // Trace 3: Congestion Percentage (Right Y-Axis, Amber)
        traces.push({
            name: portrait ? 'Congestion (%)' : (isAllRoads ? 'Congestion (Corridor Avg)' : `Congestion (#${targetData.road_id})`),
            x: congestionSeries.labels,
            y: congestionSeries.values,
            type: 'scatter',
            mode: 'lines+markers',
            line: { color: p.amber, width: 2.8 },
            marker: { size: 5, color: p.amber },
            fill: 'tozeroy',
            fillcolor: p.congestionFill,
            yaxis: 'y2',
            hovertemplate: 'Congestion: %{y:.1f}%<extra></extra>'
        });

        const allVals = [
            ...currentSeries.values,
            ...freeFlowSeries.values,
            ...congestionSeries.values
        ].filter(v => typeof v === 'number' && !isNaN(v));
        const maxVal = allVals.length > 0 ? Math.max(...allVals) : 100;
        const yMax = Math.max(10, Math.ceil(maxVal * 1.08));

        const layout = basePlotlyDualAxisLayout(xAxisLabel(activeGranularity));
        layout.datarevision = ++chartDataRevision;
        layout.yaxis.range = [0, yMax];
        layout.yaxis2.range = [0, yMax];
        Plotly.react(chartDiv, traces, layout, PLOTLY_CONFIG);
    }

    // Dataset overview metadata cache
    let datasetMetadata = {
        totalRows: null,
        startDate: null,
        endDate: null,
        totalDays: null,
        isFetched: false
    };

    async function fetchDatasetMetadata() {
        if (datasetMetadata.isFetched) return;
        try {
            const client = window.getSupabaseClient();
            if (!client) return;

            // Fetch earliest, latest timestamps, and total count in parallel
            const [earliestRes, latestRes, countRes] = await Promise.all([
                client.from('jakarta_traffic_logs')
                    .select('fetched_at')
                    .order('fetched_at', { ascending: true })
                    .limit(1),
                client.from('jakarta_traffic_logs')
                    .select('fetched_at')
                    .order('fetched_at', { ascending: false })
                    .limit(1),
                client.from('jakarta_traffic_logs')
                    .select('id', { count: 'exact', head: true })
            ]);

            const startStr = earliestRes.data?.[0]?.fetched_at;
            const endStr = latestRes.data?.[0]?.fetched_at;
            if (startStr) datasetMetadata.startDate = new Date(startStr);
            if (endStr) datasetMetadata.endDate = new Date(endStr);
            if (countRes && typeof countRes.count === 'number') {
                datasetMetadata.totalRows = countRes.count;
            }
            if (datasetMetadata.startDate && datasetMetadata.endDate) {
                const diffTime = Math.abs(datasetMetadata.endDate - datasetMetadata.startDate);
                datasetMetadata.totalDays = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
            }
            datasetMetadata.isFetched = true;

            updateKpiCards();
        } catch (e) {
            console.warn("Dataset metadata fetch warning:", e);
        }
    }

    function getCongestionBarColor(pct) {
        if (pct >= 20) return '#ef4444';
        if (pct >= 12) return '#f59e0b';
        if (pct >= 6) return '#eab308';
        return '#10b981';
    }

    function truncateRoadLabel(name, maxLen = 12) {
        if (!name || name.length <= maxLen) return name || '';
        return `${name.slice(0, maxLen - 1).trimEnd()}…`;
    }

    function renderContributorsChart() {
        if (!aggregatesCache || !contributorsChartDiv) return;
        if (contributorsLoading) contributorsLoading.classList.add("hidden");

        const roads = aggregatesCache
            .filter(r => r.road_id !== 0)
            .map(r => ({
                id: r.road_id,
                name: r.road_name || `Road #${r.road_id}`,
                congestion: r.avg_congestion_overall ?? 0,
                speed: r.avg_current_speed_overall ?? null
            }))
            .sort((a, b) => b.congestion - a.congestion || a.id - b.id);

        const totalCongestion = roads.reduce((sum, r) => sum + r.congestion, 0);
        const maxCongestion = roads.length > 0 ? Math.max(...roads.map(r => r.congestion)) : 100;
        const xMax = Math.max(10, Math.ceil(maxCongestion * 1.08));
        const chartHeight = Math.max(260, roads.length * 22 + 34);
        const leftMargin = 86;

        contributorsChartDiv.style.height = `${chartHeight}px`;

        const p = getThemePalette();
        const yCategories = roads.map((r, idx) => `${idx + 1}. ${r.name}`);
        const xValues = roads.map(r => r.congestion);
        const barColors = roads.map(r => getCongestionBarColor(r.congestion));
        const hasRoadFocus = selectedRoadId !== 0;
        const barOpacities = roads.map(r => (!hasRoadFocus || r.id === selectedRoadId ? 1 : 0.42));
        const barLineColors = roads.map(r => (hasRoadFocus && r.id === selectedRoadId ? p.accent : p.barLine));
        const barLineWidths = roads.map(r => (hasRoadFocus && r.id === selectedRoadId ? 2 : 0.6));
        const customData = roads.map((r, idx) => {
            const share = totalCongestion > 0 ? (r.congestion / totalCongestion) * 100 : 0;
            const speedText = r.speed != null ? `${r.speed.toFixed(1)} km/h` : '—';
            return [idx + 1, r.id, r.name, share, speedText];
        });

        const traces = [{
            type: 'bar',
            orientation: 'h',
            x: xValues,
            y: yCategories,
            text: xValues.map(v => `${v.toFixed(1)}%`),
            textposition: 'outside',
            textfont: { family: 'Inter, sans-serif', size: 8.5, color: p.textSecondary },
            cliponaxis: false,
            customdata: customData,
            marker: {
                color: barColors,
                opacity: barOpacities,
                line: { color: barLineColors, width: barLineWidths }
            },
            hovertemplate:
                '<b>#%{customdata[0]} Rank • Node #%{customdata[1]}</b><br>' +
                '%{customdata[2]}<br>' +
                'Avg Congestion: <b>%{x:.1f}%</b><br>' +
                'Corridor Share: <b>%{customdata[3]:.1f}%</b><br>' +
                'Avg Speed: <b>%{customdata[4]}</b><extra></extra>'
        }];

        const annotations = roads.map((r, idx) => ({
            xref: 'paper',
            x: 0,
            xshift: -(leftMargin - 6),
            yref: 'y',
            y: yCategories[idx],
            text: `${idx + 1}. ${truncateRoadLabel(r.name, 12)}`,
            xanchor: 'left',
            yanchor: 'middle',
            align: 'left',
            showarrow: false,
            font: {
                family: 'Inter, sans-serif',
                size: isPortraitMode() ? 7.5 : 8.5,
                color: hasRoadFocus && r.id === selectedRoadId ? p.accent : p.textPrimary
            }
        }));

        const portrait = isPortraitMode();
        const layout = {
            datarevision: ++chartDataRevision,
            height: chartHeight,
            paper_bgcolor: p.paperBg,
            plot_bgcolor: p.plotBg,
            font: { family: 'Inter, sans-serif', size: portrait ? 8 : 9, color: p.textSecondary },
            margin: { l: leftMargin, r: 34, t: 22, b: 6 },
            bargap: 0.28,
            showlegend: false,
            annotations,
            xaxis: {
                side: 'top',
                range: [0, xMax],
                ticksuffix: '%',
                fixedrange: true,
                gridcolor: p.gridColor,
                linecolor: p.lineColor,
                zerolinecolor: p.zeroLineColor,
                tickfont: { size: portrait ? 7.5 : 8.5, color: p.textSecondary }
            },
            yaxis: {
                autorange: 'reversed',
                type: 'category',
                showticklabels: false,
                fixedrange: true,
                linecolor: p.lineColor,
                showgrid: false
            },
            hoverlabel: {
                bgcolor: p.hoverBg,
                bordercolor: p.hoverBorder,
                font: { family: 'Inter, sans-serif', size: portrait ? 9.5 : 11, color: p.textPrimary }
            },
            autosize: true
        };

        Plotly.react(contributorsChartDiv, traces, layout, PLOTLY_CONFIG);
    }

    function updateKpiCards() {
        const formatDate = (d) => {
            if (!d || isNaN(d.getTime())) return 'N/A';
            return d.toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
            });
        };

        const totalRowsEl = document.getElementById('kpi-total-records');
        const obsPeriodEl = document.getElementById('kpi-obs-period');
        const obsSpanEl = document.getElementById('kpi-obs-span');
        const segmentsEl = document.getElementById('kpi-segments');
        const corridorAvgEl = document.getElementById('kpi-corridor-avg');

        if (totalRowsEl) {
            totalRowsEl.textContent = datasetMetadata.totalRows != null
                ? datasetMetadata.totalRows.toLocaleString('en-US')
                : '487,000+';
        }

        if (obsPeriodEl) {
            obsPeriodEl.textContent = datasetMetadata.startDate && datasetMetadata.endDate
                ? `${formatDate(datasetMetadata.startDate)} — ${formatDate(datasetMetadata.endDate)}`
                : 'Continuous history';
        }

        if (obsSpanEl) {
            obsSpanEl.textContent = datasetMetadata.totalDays
                ? `${datasetMetadata.totalDays} Days (${(datasetMetadata.totalDays / 30.4).toFixed(1)} Months)`
                : 'Continuous Logging';
        }

        if (aggregatesCache) {
            const allRoadsRow = aggregatesCache.find(r => r.road_id === 0);
            const roadRows = aggregatesCache.filter(r => r.road_id !== 0);

            if (segmentsEl) {
                segmentsEl.textContent = `${roadRows.length} Road Nodes`;
            }

            if (corridorAvgEl) {
                const avgSpeed = allRoadsRow?.avg_current_speed_overall != null
                    ? `${allRoadsRow.avg_current_speed_overall.toFixed(1)} km/h`
                    : '—';
                const avgCong = allRoadsRow?.avg_congestion_overall != null
                    ? `${allRoadsRow.avg_congestion_overall.toFixed(1)}%`
                    : '—';
                corridorAvgEl.textContent = `${avgSpeed} • ${avgCong}`;
            }
        }
    }

    // --- Aggregate dropdown listeners ---
    if (granularitySelect) {
        granularitySelect.addEventListener("change", () => {
            activeGranularity = granularitySelect.value;
            renderChart();
        });
    }

    if (roadSelect) {
        roadSelect.addEventListener("change", () => {
            selectedRoadId = parseInt(roadSelect.value, 10);
            renderChart();
        });
    }

    // ==========================================
    // HISTORICAL TELEMETRY TIMELINE CONTROLLER
    // ==========================================
    const DEFAULT_RANGE_PER_RESOLUTION = {
        "15min": "7d",
        "hourly": "7d",
        "daily": "30d",
        "weekly": "90d",
        "monthly": "1y"
    };

    const timelineResolutionSelect = document.getElementById("timeline-resolution-select");
    const timelineRangeSelect = document.getElementById("timeline-range-select");
    const timelineRoadSelect = document.getElementById("timeline-road-select");
    const timelineChartDiv = document.getElementById("timeline-plotly-chart");
    const timelineLoadingEl = document.getElementById("timeline-chart-loading");
    const timelineProgressTrack = timelineLoadingEl?.querySelector(".timeline-progress-track");
    const timelineProgressFill = document.getElementById("timeline-progress-fill");
    const timelineLoadingLabel = document.getElementById("timeline-loading-label");

    function setTimelineLoadingState({ progress = 0, indeterminate = false, message = "" } = {}) {
        if (!timelineLoadingEl) return;
        timelineLoadingEl.classList.remove("hidden");

        if (message) {
            timelineLoadingEl.classList.add("is-message");
            if (timelineLoadingLabel) timelineLoadingLabel.textContent = message;
            return;
        }

        timelineLoadingEl.classList.remove("is-message");
        if (timelineLoadingLabel) timelineLoadingLabel.textContent = "";

        if (timelineProgressFill) {
            timelineProgressFill.classList.toggle("indeterminate", indeterminate);
            if (!indeterminate) {
                const pct = Math.max(0, Math.min(100, Math.round(progress)));
                timelineProgressFill.style.width = `${pct}%`;
                timelineProgressTrack?.setAttribute("aria-valuenow", String(pct));
            } else {
                timelineProgressFill.style.width = "";
                timelineProgressTrack?.removeAttribute("aria-valuenow");
            }
        }
    }

    function parseTimelineDate(val) {
        if (!val) return new Date();
        if (val.length === 7) return new Date(`${val}-01T00:00:00`);
        return new Date(val.replace(" ", "T"));
    }

    function applyTimelineZoom(rangePreset) {
        if (!timelineChartDiv || !window.Plotly) return;
        timelineRange = rangePreset;

        if (timelineRangeSelect) {
            timelineRangeSelect.value = rangePreset;
        }

        if (rangePreset === "all") {
            Plotly.relayout(timelineChartDiv, {
                "xaxis.autorange": true
            });
            return;
        }

        if (!currentTimelineXVals || currentTimelineXVals.length === 0) return;

        const latestStr = currentTimelineXVals[currentTimelineXVals.length - 1];
        const endDate = parseTimelineDate(latestStr);
        const startDate = new Date(endDate.getTime());

        if (rangePreset === "1d") {
            startDate.setDate(startDate.getDate() - 1);
        } else if (rangePreset === "7d") {
            startDate.setDate(startDate.getDate() - 7);
        } else if (rangePreset === "30d") {
            startDate.setDate(startDate.getDate() - 30);
        } else if (rangePreset === "90d") {
            startDate.setDate(startDate.getDate() - 90);
        } else if (rangePreset === "1y") {
            startDate.setFullYear(startDate.getFullYear() - 1);
        }

        const fmtStart = startDate.toISOString().replace("T", " ").substring(0, 19);
        const fmtEnd = endDate.toISOString().replace("T", " ").substring(0, 19);

        Plotly.relayout(timelineChartDiv, {
            "xaxis.autorange": false,
            "xaxis.range": [fmtStart, fmtEnd]
        });
    }

    const CHUNKED_RESOLUTIONS = new Set(["15min", "hourly"]);
    const TIMELINE_CHUNK_DAYS = 30;

    function parseRpcTimelinePayload(data) {
        let rawData = data;
        if (typeof rawData === "string") {
            try { rawData = JSON.parse(rawData); } catch (e) {}
        }
        return Array.isArray(rawData) ? rawData : [];
    }

    function buildTimelineDateChunks(startDate, endDate, chunkDays = TIMELINE_CHUNK_DAYS) {
        if (!startDate || !endDate || isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
            return [];
        }
        // Align chunk boundaries to UTC+7 (Asia/Jakarta) midnight so buckets never split across chunks
        const jakartaOffsetMs = 7 * 60 * 60 * 1000;
        const startLocalDay = Math.floor((startDate.getTime() + jakartaOffsetMs) / 86400000) * 86400000 - jakartaOffsetMs;
        const endMs = endDate.getTime();
        const chunkSpanMs = chunkDays * 86400000;

        const chunks = [];
        for (let cursor = startLocalDay; cursor <= endMs; cursor += chunkSpanMs) {
            const chunkEnd = Math.min(cursor + chunkSpanMs - 1, endMs);
            chunks.push({
                start: new Date(cursor).toISOString(),
                end: new Date(chunkEnd).toISOString()
            });
        }
        return chunks;
    }

    async function fetchHistoricalTimeline() {
        if (!timelineChartDiv) return;
        const requestId = ++latestTimelineRequestId;

        setTimelineLoadingState({ indeterminate: true });

        try {
            const client = window.getSupabaseClient();
            if (!client) throw new Error("Supabase client not initialized");

            const roadParam = timelineRoad === "ALL" ? null : timelineRoad;

            if (!datasetMetadata.isFetched) {
                await fetchDatasetMetadata();
                if (requestId !== latestTimelineRequestId) return;
            }

            const shouldChunk = CHUNKED_RESOLUTIONS.has(timelineResolution);
            const chunks = shouldChunk
                ? buildTimelineDateChunks(datasetMetadata.startDate, datasetMetadata.endDate)
                : [];

            let timelineData = [];

            if (chunks.length > 1) {
                const byBucketTime = new Map();
                setTimelineLoadingState({ progress: 4 });
                for (let i = 0; i < chunks.length; i++) {
                    const { data, error } = await client.rpc("get_historical_traffic_timeline", {
                        p_road_name: roadParam,
                        p_resolution: timelineResolution,
                        p_start_date: chunks[i].start,
                        p_end_date: chunks[i].end
                    });
                    if (requestId !== latestTimelineRequestId) return;
                    if (error) throw error;

                    for (const row of parseRpcTimelinePayload(data)) {
                        if (row && row.bucket_time) {
                            byBucketTime.set(row.bucket_time, row);
                        }
                    }
                    setTimelineLoadingState({ progress: ((i + 1) / chunks.length) * 100 });
                }
                timelineData = Array.from(byBucketTime.values());
            } else {
                const { data, error } = await client.rpc("get_historical_traffic_timeline", {
                    p_road_name: roadParam,
                    p_resolution: timelineResolution,
                    p_start_date: null,
                    p_end_date: null
                });
                if (requestId !== latestTimelineRequestId) return;
                if (error) throw error;
                setTimelineLoadingState({ progress: 100 });
                timelineData = parseRpcTimelinePayload(data);
            }

            renderTimelineChart(timelineData);
        } catch (err) {
            if (requestId !== latestTimelineRequestId) return;
            console.error("Error fetching historical traffic timeline:", err);
            setTimelineLoadingState({ message: `Failed to load timeline: ${err.message || 'RPC error'}` });
        }
    }

    function renderTimelineChart(timelineData) {
        if (!timelineChartDiv || !window.Plotly) return;
        lastTimelineData = timelineData;

        if (!timelineData || timelineData.length === 0) {
            setTimelineLoadingState({ message: "No telemetry records found for this selection." });
            Plotly.purge(timelineChartDiv);
            currentTimelineXVals = [];
            return;
        }

        if (timelineLoadingEl) {
            timelineLoadingEl.classList.add("hidden");
        }

        const xVals = [];
        const speedVals = [];
        const freeFlowVals = [];
        const congestionVals = [];

        timelineData.forEach(row => {
            xVals.push(row.bucket_time);
            speedVals.push(row.avg_current_speed != null ? parseFloat(row.avg_current_speed) : null);
            freeFlowVals.push(row.avg_free_flow_speed != null ? parseFloat(row.avg_free_flow_speed) : null);
            congestionVals.push(row.avg_congestion != null ? parseFloat(row.avg_congestion) : null);
        });

        currentTimelineXVals = xVals;

        // Calculate initial zoom range based on active preset (while loading 100% of data for panning)
        let initialXRange = undefined;
        let isAutorange = true;

        if (timelineRange && timelineRange !== "all" && xVals.length > 0) {
            const latestStr = xVals[xVals.length - 1];
            const endDate = parseTimelineDate(latestStr);
            const startDate = new Date(endDate.getTime());

            if (timelineRange === "1d") {
                startDate.setDate(startDate.getDate() - 1);
            } else if (timelineRange === "7d") {
                startDate.setDate(startDate.getDate() - 7);
            } else if (timelineRange === "30d") {
                startDate.setDate(startDate.getDate() - 30);
            } else if (timelineRange === "90d") {
                startDate.setDate(startDate.getDate() - 90);
            } else if (timelineRange === "1y") {
                startDate.setFullYear(startDate.getFullYear() - 1);
            }

            const fmtStart = startDate.toISOString().replace("T", " ").substring(0, 19);
            const fmtEnd = endDate.toISOString().replace("T", " ").substring(0, 19);
            initialXRange = [fmtStart, fmtEnd];
            isAutorange = false;
        }

        const p = getThemePalette();
        const portrait = isPortraitMode();
        const traceType = xVals.length > 2500 ? "scattergl" : "scatter";

        // Trace 1: Current Speed (Left Y-Axis, Primary Accent)
        const speedTrace = {
            name: portrait ? "Current Speed" : "Current Speed (km/h)",
            x: xVals,
            y: speedVals,
            type: traceType,
            mode: "lines",
            line: { color: p.accent, width: 2.2 },
            yaxis: "y",
            hovertemplate: "Speed: %{y:.1f} km/h<extra></extra>"
        };

        // Trace 2: Free Flow Baseline (Left Y-Axis, Dashed Muted Slate)
        const freeFlowTrace = {
            name: portrait ? "Free Flow" : "Free Flow Speed (km/h)",
            x: xVals,
            y: freeFlowVals,
            type: traceType,
            mode: "lines",
            line: { color: p.textMuted, width: 1.5, dash: "dot" },
            yaxis: "y",
            hovertemplate: "Free Flow: %{y:.1f} km/h<extra></extra>"
        };

        // Trace 3: Congestion Percentage (Right Y-Axis, Amber)
        const congestionTrace = {
            name: "Congestion (%)",
            x: xVals,
            y: congestionVals,
            type: traceType,
            mode: "lines",
            line: { color: p.amber, width: 2.2 },
            fill: "tozeroy",
            fillcolor: p.congestionFill,
            yaxis: "y2",
            hovertemplate: "Congestion: %{y:.1f}%<extra></extra>"
        };

        const roadTitle = timelineRoad === "ALL" ? "All Roads (Corridor Average)" : timelineRoad;
        const resTitleMap = {
            "15min": "15-Minute Resolution",
            "hourly": "Hourly Resolution",
            "daily": "Daily Resolution",
            "weekly": "Weekly Resolution",
            "monthly": "Monthly Resolution"
        };

        const allTimelineVals = [...speedVals, ...freeFlowVals, ...congestionVals].filter(v => typeof v === 'number' && !isNaN(v));
        const maxTimelineVal = allTimelineVals.length > 0 ? Math.max(...allTimelineVals) : 100;
        const timelineYMax = Math.max(10, Math.ceil(maxTimelineVal * 1.08));

        const tBaseFont = portrait ? 8.5 : 10;
        const tTickFont = portrait ? 7.5 : 9;
        const tHoverFont = portrait ? 9.5 : 11;

        const layout = {
            datarevision: ++chartDataRevision,
            paper_bgcolor: p.paperBg,
            plot_bgcolor: p.plotBg,
            hovermode: "x unified",
            dragmode: "pan", // Click & drag pans left and right smoothly
            hoverlabel: {
                bgcolor: p.hoverBg,
                bordercolor: p.hoverBorder,
                font: { color: p.textPrimary, family: "Inter, sans-serif", size: tHoverFont }
            },
            showlegend: portrait,
            legend: portrait ? {
                orientation: "h",
                x: 0.5,
                xanchor: "center",
                y: 1.02,
                yanchor: "bottom",
                bgcolor: "rgba(0,0,0,0)",
                font: { size: 8, color: p.textSecondary, family: "Inter, sans-serif" },
                itemwidth: 20
            } : undefined,
            xaxis: {
                tickfont: { color: p.textSecondary, size: tTickFont, family: "Inter, sans-serif" },
                gridcolor: p.gridColor,
                linecolor: p.lineColor,
                zeroline: false,
                autorange: isAutorange,
                range: initialXRange,
                fixedrange: false // Pan & zoom enabled horizontally
            },
            yaxis: {
                title: { text: "Speed (km/h)", font: { color: p.accent, size: tBaseFont, family: "Inter, sans-serif" } },
                tickfont: { color: p.accent, size: tTickFont, family: "Inter, sans-serif" },
                gridcolor: p.gridColor,
                linecolor: p.lineColor,
                range: [0, timelineYMax],
                zerolinecolor: p.zeroLineColor,
                fixedrange: true // Keeps speed axis stable while panning across time
            },
            yaxis2: {
                title: { text: "Congestion (%)", font: { color: p.amber, size: tBaseFont, family: "Inter, sans-serif" } },
                tickfont: { color: p.amber, size: tTickFont, family: "Inter, sans-serif" },
                showgrid: false,
                overlaying: "y",
                side: "right",
                range: [0, timelineYMax],
                zeroline: false,
                linecolor: p.lineColor,
                fixedrange: true
            },
            margin: portrait ? { l: 38, r: 38, t: 26, b: 22 } : { l: 44, r: 44, t: 8, b: 24 }
        };

        const config = {
            responsive: true,
            scrollZoom: true, // Smooth mouse wheel / pinch zoom
            displayModeBar: true,
            modeBarButtonsToRemove: ["lasso2d", "select2d"],
            displaylogo: false
        };

        Plotly.react(timelineChartDiv, [speedTrace, freeFlowTrace, congestionTrace], layout, config);

        // Sync active zoom preset dropdown
        if (timelineRangeSelect) {
            timelineRangeSelect.value = timelineRange;
        }

        // Listen for manual panning/zooming to update preset dropdown state
        timelineChartDiv.removeAllListeners?.("plotly_relayout");
        timelineChartDiv.on?.("plotly_relayout", (eventData) => {
            if (eventData["xaxis.autorange"]) {
                timelineRange = "all";
                if (timelineRangeSelect) timelineRangeSelect.value = "all";
            }
        });
    }

    // Attach timeline dropdown listeners
    if (timelineResolutionSelect) {
        timelineResolutionSelect.addEventListener("change", () => {
            timelineResolution = timelineResolutionSelect.value;

            // Auto-select resolution's designated default zoom preset
            const defaultPreset = DEFAULT_RANGE_PER_RESOLUTION[timelineResolution] || "all";
            timelineRange = defaultPreset;
            if (timelineRangeSelect) timelineRangeSelect.value = timelineRange;

            fetchHistoricalTimeline();
        });
    }

    if (timelineRangeSelect) {
        timelineRangeSelect.addEventListener("change", () => {
            applyTimelineZoom(timelineRangeSelect.value);
        });
    }

    if (timelineRoadSelect) {
        timelineRoadSelect.addEventListener("change", () => {
            timelineRoad = timelineRoadSelect.value;
            fetchHistoricalTimeline();
        });
    }

    function resizeAllCharts() {
        if (!window.Plotly) return;
        [chartDiv, timelineChartDiv, contributorsChartDiv].forEach(el => {
            if (el && el.offsetParent !== null) {
                Plotly.Plots.resize(el);
            }
        });
    }

    window.addEventListener("resize", () => {
        map.invalidateSize();
        resizeAllCharts();
    });

    // --- COLLAPSIBLE PANELS (SIDEBAR & GRAPHS DRAWER) ---
    const sidebarPanel = document.getElementById("sidebar-panel");
    const sidebarCollapseBtn = document.getElementById("sidebar-collapse-btn");
    const toggleSidebarHeaderBtn = document.getElementById("toggle-sidebar-header-btn");

    const graphsDrawer = document.getElementById("graphs-drawer");
    const graphsCollapseBtn = document.getElementById("graphs-collapse-btn");
    const toggleGraphsHeaderBtn = document.getElementById("toggle-graphs-header-btn");

    function syncHeaderButtons() {
        if (toggleSidebarHeaderBtn && sidebarPanel) {
            toggleSidebarHeaderBtn.classList.toggle("active", !sidebarPanel.classList.contains("collapsed"));
        }
        if (toggleGraphsHeaderBtn && graphsDrawer) {
            toggleGraphsHeaderBtn.classList.toggle("active", !graphsDrawer.classList.contains("collapsed"));
        }
    }

    function toggleSidebar() {
        if (!sidebarPanel) return;
        const willOpen = sidebarPanel.classList.contains("collapsed");
        sidebarPanel.classList.toggle("collapsed");
        if (willOpen && isPortraitMode() && graphsDrawer && !graphsDrawer.classList.contains("collapsed")) {
            graphsDrawer.classList.add("collapsed");
            if (graphsCollapseBtn) {
                graphsCollapseBtn.setAttribute("aria-expanded", "false");
            }
        }
        syncHeaderButtons();
        setTimeout(() => {
            map.invalidateSize();
            resizeAllCharts();
        }, 320);
    }

    function toggleGraphsDrawer() {
        if (!graphsDrawer) return;
        const isCollapsed = graphsDrawer.classList.toggle("collapsed");
        if (graphsCollapseBtn) {
            graphsCollapseBtn.setAttribute("aria-expanded", String(!isCollapsed));
        }
        if (!isCollapsed && isPortraitMode() && sidebarPanel && !sidebarPanel.classList.contains("collapsed")) {
            sidebarPanel.classList.add("collapsed");
        }
        syncHeaderButtons();
        setTimeout(() => {
            map.invalidateSize();
            if (!isCollapsed) {
                resizeAllCharts();
            }
        }, 320);
    }

    function enforcePortraitPanelExclusivity(isInitialLoad = false) {
        if (!isPortraitMode()) return;
        if (isInitialLoad) {
            sidebarPanel?.classList.add("collapsed");
            if (graphsDrawer) {
                graphsDrawer.classList.add("collapsed");
                graphsCollapseBtn?.setAttribute("aria-expanded", "false");
            }
        } else if (
            sidebarPanel && !sidebarPanel.classList.contains("collapsed") &&
            graphsDrawer && !graphsDrawer.classList.contains("collapsed")
        ) {
            graphsDrawer.classList.add("collapsed");
            graphsCollapseBtn?.setAttribute("aria-expanded", "false");
        }
        syncHeaderButtons();
    }

    // --- KPI CONVEYOR CLONES (PORTRAIT MODE) ---
    function setupKpiConveyorClones() {
        const kpiTrack = document.getElementById("kpi-track");
        if (!kpiTrack || kpiTrack.dataset.cloned === "true") return;
        const originals = Array.from(kpiTrack.querySelectorAll(":scope > .kpi-card"));
        if (originals.length === 0) return;

        const pairs = originals.map(orig => {
            const clone = orig.cloneNode(true);
            clone.classList.add("kpi-card-clone");
            clone.setAttribute("aria-hidden", "true");
            clone.removeAttribute("id");
            clone.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
            kpiTrack.appendChild(clone);
            return { orig, clone };
        });

        kpiTrack.dataset.cloned = "true";

        let syncRaf = null;
        const syncAllClones = () => {
            if (syncRaf) cancelAnimationFrame(syncRaf);
            syncRaf = requestAnimationFrame(() => {
                pairs.forEach(({ orig, clone }) => {
                    const temp = orig.cloneNode(true);
                    temp.removeAttribute("id");
                    temp.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
                    clone.innerHTML = temp.innerHTML;
                });
            });
        };

        const observer = new MutationObserver(syncAllClones);
        originals.forEach(orig => {
            observer.observe(orig, { childList: true, subtree: true, characterData: true });
        });
    }

    setupKpiConveyorClones();
    enforcePortraitPanelExclusivity(true);

    portraitMediaQuery.addEventListener("change", () => {
        enforcePortraitPanelExclusivity(false);
        renderChart();
        renderContributorsChart();
        if (lastTimelineData) {
            renderTimelineChart(lastTimelineData);
        }
        setTimeout(() => {
            map.invalidateSize();
            resizeAllCharts();
        }, 320);
    });

    // --- PORTRAIT GRAPH TAB SWITCHER ---
    const portraitGraphTabs = document.querySelectorAll(".graphs-portrait-tab");
    portraitGraphTabs.forEach(tab => {
        tab.addEventListener("click", () => {
            const targetGraph = tab.getAttribute("data-portrait-graph");
            if (!targetGraph || !graphsDrawer) return;
            graphsDrawer.dataset.portraitGraph = targetGraph;
            portraitGraphTabs.forEach(btn => {
                const isActive = btn === tab;
                btn.classList.toggle("active", isActive);
                btn.setAttribute("aria-selected", String(isActive));
            });
            requestAnimationFrame(() => {
                resizeAllCharts();
            });
        });
    });

    sidebarCollapseBtn?.addEventListener("click", toggleSidebar);
    toggleSidebarHeaderBtn?.addEventListener("click", toggleSidebar);

    graphsCollapseBtn?.addEventListener("click", toggleGraphsDrawer);
    graphsCollapseBtn?.addEventListener("keydown", (e) => {
        if (e.target !== graphsCollapseBtn) return;
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggleGraphsDrawer();
        }
    });
    toggleGraphsHeaderBtn?.addEventListener("click", toggleGraphsDrawer);

    // --- GRAPHS EXPLANATION MODAL ---
    const graphsInfoBtns = document.querySelectorAll("[data-graph-info]");
    const graphsInfoModal = document.getElementById("graphs-info-modal");
    const graphsInfoCloseBtn = document.getElementById("graphs-info-close-btn");
    const graphsInfoTabs = document.querySelectorAll("[data-graph-tab]");
    const graphsInfoPanels = document.querySelectorAll("[data-graph-panel]");
    let lastOpenedInfoBtn = null;

    function setActiveGraphInfoTab(graphKey) {
        graphsInfoTabs.forEach(tab => {
            const isMatch = tab.getAttribute("data-graph-tab") === graphKey;
            tab.classList.toggle("active", isMatch);
            tab.setAttribute("aria-selected", String(isMatch));
        });
        graphsInfoPanels.forEach(panel => {
            const isMatch = panel.getAttribute("data-graph-panel") === graphKey;
            panel.hidden = !isMatch;
        });
    }

    function setGraphsInfoModalOpen(isOpen, graphKey = null, triggerBtn = null) {
        if (!graphsInfoModal) return;
        if (isOpen && graphKey) {
            setActiveGraphInfoTab(graphKey);
        }
        graphsInfoModal.hidden = !isOpen;
        graphsInfoBtns.forEach(btn => {
            const isActiveTrigger = isOpen && (btn === triggerBtn || btn.getAttribute("data-graph-info") === graphKey);
            btn.setAttribute("aria-expanded", String(isActiveTrigger));
        });
        if (isOpen) {
            if (triggerBtn) lastOpenedInfoBtn = triggerBtn;
            graphsInfoCloseBtn?.focus();
        } else {
            lastOpenedInfoBtn?.focus();
            lastOpenedInfoBtn = null;
        }
    }

    graphsInfoBtns.forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const graphKey = btn.getAttribute("data-graph-info") || "aggregate";
            setGraphsInfoModalOpen(true, graphKey, btn);
        });
    });

    graphsInfoTabs.forEach(tab => {
        tab.addEventListener("click", () => {
            const graphKey = tab.getAttribute("data-graph-tab");
            if (graphKey) setActiveGraphInfoTab(graphKey);
        });
    });

    graphsInfoCloseBtn?.addEventListener("click", () => {
        setGraphsInfoModalOpen(false);
    });

    graphsInfoModal?.addEventListener("click", (e) => {
        if (e.target === graphsInfoModal) {
            setGraphsInfoModalOpen(false);
        }
    });

    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape") return;
        if (graphsInfoModal && !graphsInfoModal.hidden) {
            setGraphsInfoModalOpen(false);
        } else if (selectedRoadId !== 0) {
            deselectRoadFocus();
        }
    });

    // --- Theme Toggle (Default: Light, Optional: Dark) ---
    const themeToggleBtn = document.getElementById("theme-toggle-btn");
    const themeToggleLabel = document.getElementById("theme-toggle-label");

    function syncThemeToggleUI() {
        const current = getActiveTheme();
        if (themeToggleLabel) {
            themeToggleLabel.textContent = current === "dark" ? "Light" : "Dark";
        }
        if (themeToggleBtn) {
            themeToggleBtn.setAttribute(
                "title",
                current === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"
            );
            themeToggleBtn.setAttribute(
                "aria-label",
                current === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"
            );
        }
    }

    function applyTheme(nextTheme) {
        document.documentElement.dataset.theme = nextTheme;
        try {
            localStorage.setItem("traffic-theme", nextTheme);
        } catch (e) {
            // Ignore storage restrictions
        }
        syncThemeToggleUI();

        // Swap Leaflet basemap
        if (activeTileLayer) {
            map.removeLayer(activeTileLayer);
        }
        activeTileLayer = L.tileLayer(BASEMAP_URLS[nextTheme], {
            maxZoom: 16,
            attribution: "Tiles &copy; Esri"
        }).addTo(map);

        // Re-render node cards, map markers, and Plotly charts with updated tokens
        themeRevision += 1;
        if (allRecords.length > 0) {
            filterAndRenderList();
        }
        syncFocusedMarkerStyles();

        if (window.Plotly) {
            [chartDiv, contributorsChartDiv, timelineChartDiv].forEach(el => {
                if (el) Plotly.purge(el);
            });
        }

        renderChart();
        renderContributorsChart();
        if (lastTimelineData) {
            renderTimelineChart(lastTimelineData);
        } else {
            fetchHistoricalTimeline();
        }
        requestAnimationFrame(() => resizeAllCharts());
    }

    syncThemeToggleUI();
    themeToggleBtn?.addEventListener("click", () => {
        const nextTheme = getActiveTheme() === "dark" ? "light" : "dark";
        applyTheme(nextTheme);
    });

    syncHeaderButtons();

    // Observe map stage & graphs body for smooth dynamic resizing
    const mapStageEl = document.getElementById("map-stage");
    if (window.ResizeObserver && mapStageEl) {
        const ro = new ResizeObserver(() => {
            map.invalidateSize();
            resizeAllCharts();
        });
        ro.observe(mapStageEl);
        if (graphsDrawer) ro.observe(graphsDrawer);
    }

    // --- Initial analytics load ---
    Promise.all([fetchTrafficAggregates(), fetchDatasetMetadata()]).then(() => {
        updateKpiCards();
        renderChart();
        renderContributorsChart();
        fetchHistoricalTimeline();
    });
});
