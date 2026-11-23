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

    // --- LEAFLET MAP INITIALIZATION (ESRI World Dark Gray Canvas) ---
    const map = L.map('traffic-map', {
        zoomControl: true,
        attributionControl: false
    }).setView([-6.1850, 106.8000], 12);

    // Single 3rd-Party Free Basemap: Esri World Dark Gray Canvas
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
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

            if (log && typeof log.current_speed === 'number') {
                speedSum += log.current_speed;
                speedCount++;
            }
        });

        const avgSpeed = speedCount > 0 ? Math.round(speedSum / speedCount) : 0;

        const statTotal = document.getElementById('stat-total');
        const statMacet = document.getElementById('stat-macet');
        const statPadat = document.getElementById('stat-padat');
        const statSpeed = document.getElementById('stat-speed');

        if (statTotal) statTotal.innerText = total;
        if (statMacet) statMacet.innerText = macet;
        if (statPadat) statPadat.innerText = padat;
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

            let hexCode = '#00C851'; // Green
            let alphaBg = 'rgba(0, 200, 81, 0.03)';
            
            if (status === 'Macet Total') {
                hexCode = '#D93025'; // Red
                alphaBg = 'rgba(217, 48, 37, 0.08)';
            } else if (status === 'Padat Merayap') {
                hexCode = '#F9AB00'; // Amber
                alphaBg = 'rgba(249, 171, 0, 0.06)';
            }

            const layerInfo = getNodeLayer(node.id);

            const card = document.createElement('div');
            card.className = 'node-card';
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

            // Clicking a card zooms map to marker and triggers its popup
            card.addEventListener('click', () => {
                document.querySelectorAll('.node-card').forEach(c => c.classList.remove('active'));
                card.classList.add('active');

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

                let hexCode = '#00C851'; // Green
                if (status === 'Macet Total') {
                    hexCode = '#D93025'; // Red
                } else if (status === 'Padat Merayap') {
                    hexCode = '#F9AB00'; // Amber
                }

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

                    // Core center anchor dot - colored directly by traffic status (Lancar = Green, Padat = Amber, Macet = Red)
                    const centerDot = L.circleMarker(targetPoint, {
                        radius: 6,
                        fillColor: hexCode,
                        color: '#FFFFFF',
                        weight: 1.5,
                        fillOpacity: 1
                    });

                    // Quick hover tooltip
                    centerDot.bindTooltip(`#${coordNode.id} ${coordNode.road_name}`, {
                        direction: 'top',
                        offset: [0, -8],
                        className: 'custom-node-tooltip'
                    });

                    const popupContent = `
                        <div style="font-family:'Inter',sans-serif; padding:2px;">
                            <strong style="color:${layerInfo.color}; font-size:11px; text-transform:uppercase; letter-spacing:0.05em;">Node #${coordNode.id} • ${layerInfo.name}</strong><br>
                            <strong style="font-size:13px; display:block; margin:4px 0 6px 0; color:#FFF; line-height:1.3;">${coordNode.road_name}</strong>
                            <div style="font-size:11px; color:#A0AEC0; border-top:1px solid rgba(255,255,255,0.1); padding-top:6px; display:flex; flex-direction:column; gap:3px;">
                                <div>Status: <strong style="color: ${hexCode};">${status}</strong></div>
                                <div>Speed: <strong style="color:#FFF;">${current_speed} km/h</strong></div>
                                <div>Congestion Index: <strong style="color:#FFF;">${congestion_percentage}%</strong></div>
                            </div>
                        </div>
                    `;

                    areaBubble.bindPopup(popupContent);
                    centerDot.bindPopup(popupContent);

                    // Mouse hover visual feedback
                    areaBubble.on('mouseover', function () { this.setStyle({ fillOpacity: 0.22, weight: 2 }); });
                    areaBubble.on('mouseout', function () { this.setStyle({ fillOpacity: 0.1, weight: 1.2 }); });

                    // Clicking marker triggers sidebar highlight and scroll sync
                    const handleMarkerClick = () => {
                        map.flyTo(targetPoint, 15, { animate: true, duration: 0.8 });
                        
                        const card = document.getElementById(`node-card-${coordNode.id}`);
                        if (card) {
                            document.querySelectorAll('.node-card').forEach(c => c.classList.remove('active'));
                            card.classList.add('active');
                            card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }
                    };

                    areaBubble.on('click', handleMarkerClick);
                    centerDot.on('click', handleMarkerClick);

                    trafficVectorGroup.addLayer(areaBubble);
                    trafficVectorGroup.addLayer(centerDot);

                    markerMap.set(coordNode.id, { marker: centerDot, bubble: areaBubble });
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
    let activeCategory = "speed";
    let activeGranularity = "day";
    let selectedRoadId = 0; // 0 = All Roads

    const chartDiv = document.getElementById("plotly-chart");
    const summaryTableWrapper = document.getElementById("summary-table-wrapper");
    const chartLoading = document.getElementById("chart-loading");
    const subTabsContainer = document.getElementById("sub-tabs-container");
    const roadSelect = document.getElementById("road-select");
    const roadSelectorRow = document.querySelector(".road-selector-row");

    const categoryButtons = document.querySelectorAll(".category-tabs .tab-btn");
    const subTabButtons = document.querySelectorAll(".sub-tabs .sub-tab-btn");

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

    // --- Plotly dark theme layout ---
    function basePlotlyLayout(title, xTitle, yTitle, hovermode = 'x unified') {
        return {
            title: {
                text: title,
                font: { family: 'Inter, sans-serif', size: 14.5, color: '#E0E0E0' },
                x: 0.02,
                xanchor: 'left',
                y: 0.98,
                yanchor: 'top',
                pad: { b: 12 }
            },
            paper_bgcolor: '#000000',
            plot_bgcolor: '#000000',
            font: { family: 'Inter, sans-serif', size: 11, color: '#8f93a1' },
            xaxis: {
                title: { text: xTitle, font: { size: 12, color: '#6f7380' } },
                gridcolor: '#1a1a1a',
                linecolor: '#1a1a1a',
                tickfont: { size: 10, color: '#6f7380' },
                tickangle: -45
            },
            yaxis: {
                title: { text: yTitle, font: { size: 12, color: '#6f7380' } },
                gridcolor: '#1a1a1a',
                linecolor: '#1a1a1a',
                tickfont: { size: 10, color: '#6f7380' },
                zeroline: false
            },
            margin: { l: 65, r: 30, t: 95, b: 70 },
            showlegend: true,
            legend: {
                font: { size: 11, color: '#8f93a1' },
                bgcolor: 'rgba(0,0,0,0)',
                orientation: 'h',
                x: 0.5,
                xanchor: 'center',
                y: 1.05,
                yanchor: 'bottom'
            },
            hovermode: hovermode,
            hoverlabel: {
                bgcolor: 'rgba(10,13,20,0.95)',
                bordercolor: 'rgba(255,255,255,0.15)',
                font: { family: 'Inter, sans-serif', size: 12, color: '#E0E0E0' }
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

    // --- Render chart based on current state ---
    function renderChart() {
        if (!aggregatesCache || aggregatesCache.length === 0) return;

        const roadData = aggregatesCache.find(r => r.road_id === selectedRoadId);
        if (!roadData && selectedRoadId !== 0) return;

        if (chartLoading) chartLoading.classList.add("hidden");

        const roadLabel = selectedRoadId === 0
            ? 'All Roads'
            : `#${roadData.road_id} ${roadData.road_name}`;

        if (activeCategory === 'table_data') {
            if (chartDiv) chartDiv.style.display = 'none';
            if (summaryTableWrapper) summaryTableWrapper.style.display = 'block';
            renderDataSummary();
        } else {
            if (summaryTableWrapper) summaryTableWrapper.style.display = 'none';
            if (chartDiv) chartDiv.style.display = 'block';

            if (activeCategory === 'speed') {
                renderSpeedChart(roadData, roadLabel);
            } else if (activeCategory === 'congestion') {
                renderCongestionChart(roadData, roadLabel);
            } else if (activeCategory === 'contributors') {
                renderContributorsChart();
            }

            // Ensure Plotly resizes accurately when transitioning back from display: none
            setTimeout(() => {
                if (chartDiv && window.Plotly) {
                    Plotly.Plots.resize(chartDiv);
                }
            }, 60);
        }
    }

    function renderSpeedChart(roadData, roadLabel) {
        const isAllRoads = selectedRoadId === 0;
        const allRoadsData = aggregatesCache.find(r => r.road_id === 0);
        const traces = [];

        if (isAllRoads) {
            // 1. Draw each individual road using its unique chromatic palette color
            const individualRoads = aggregatesCache.filter(r => r.road_id !== 0);
            individualRoads.forEach(road => {
                const s = extractSeries(road, activeGranularity, 'current_speed');
                const roadColor = getRoadColor(road.road_id, 0.45);
                traces.push({
                    x: s.labels,
                    y: s.values,
                    name: `#${road.road_id} ${road.road_name}`,
                    type: 'scatter',
                    mode: 'lines',
                    line: { color: roadColor, width: 1.3 },
                    hovertemplate: '<b>%{data.name}</b><br>%{x}: %{y:.1f} km/h<extra></extra>',
                    showlegend: false
                });
            });

            // 2. Prominently highlighted combined "All Roads" average lines
            if (allRoadsData) {
                const allCurrent = extractSeries(allRoadsData, activeGranularity, 'current_speed');
                const allFreeFlow = extractSeries(allRoadsData, activeGranularity, 'free_flow_speed');

                traces.push({
                    x: allCurrent.labels,
                    y: allCurrent.values,
                    name: 'All Roads — Current Speed (Avg)',
                    type: 'scatter',
                    mode: 'lines+markers',
                    line: { color: '#ffffff', width: 3.8 },
                    marker: { size: 6, color: '#ef4444', line: { color: '#ffffff', width: 1.5 } },
                    hovertemplate: '<b>All Roads (Current Avg)</b><br>%{x}: <b>%{y:.1f} km/h</b><extra></extra>',
                    showlegend: true
                });

                traces.push({
                    x: allFreeFlow.labels,
                    y: allFreeFlow.values,
                    name: 'All Roads — Free Flow (Avg)',
                    type: 'scatter',
                    mode: 'lines',
                    line: { color: '#38bdf8', width: 2.5, dash: 'dash' },
                    hovertemplate: '<b>All Roads (Free Flow Avg)</b><br>%{x}: <b>%{y:.1f} km/h</b><extra></extra>',
                    showlegend: true
                });
            }

            const title = `Average Speed ${granularityLabel(activeGranularity)} — All Roads with Combined Average`;
            const layout = basePlotlyLayout(title, xAxisLabel(activeGranularity), 'Speed (km/h)', 'closest');
            Plotly.react(chartDiv, traces, layout, PLOTLY_CONFIG);
        } else {
            // Single road selected: road's signature palette color
            const freeFlow = extractSeries(roadData, activeGranularity, 'free_flow_speed');
            const current = extractSeries(roadData, activeGranularity, 'current_speed');
            const roadColor = getRoadColor(roadData.road_id, 1);

            traces.push({
                x: current.labels,
                y: current.values,
                name: `Current Speed (#${roadData.road_id})`,
                type: 'scatter',
                mode: 'lines+markers',
                line: { color: roadColor, width: 3 },
                marker: { size: 6, color: roadColor, line: { color: '#ffffff', width: 1 } }
            });

            traces.push({
                x: freeFlow.labels,
                y: freeFlow.values,
                name: 'Free Flow Speed',
                type: 'scatter',
                mode: 'lines',
                line: { color: '#38bdf8', width: 2.2, dash: 'dash' }
            });

            if (allRoadsData) {
                const allCurrent = extractSeries(allRoadsData, activeGranularity, 'current_speed');
                traces.push({
                    x: allCurrent.labels,
                    y: allCurrent.values,
                    name: 'All Roads Benchmark',
                    type: 'scatter',
                    mode: 'lines',
                    line: { color: 'rgba(255, 255, 255, 0.4)', width: 1.5, dash: 'dot' }
                });
            }

            const title = `Average Speed ${granularityLabel(activeGranularity)} — ${roadLabel}`;
            const layout = basePlotlyLayout(title, xAxisLabel(activeGranularity), 'Speed (km/h)', 'x unified');
            Plotly.react(chartDiv, traces, layout, PLOTLY_CONFIG);
        }
    }

    function renderCongestionChart(roadData, roadLabel) {
        const isAllRoads = selectedRoadId === 0;
        const allRoadsData = aggregatesCache.find(r => r.road_id === 0);
        const traces = [];

        if (isAllRoads) {
            // 1. Draw each individual road using its unique chromatic palette color
            const individualRoads = aggregatesCache.filter(r => r.road_id !== 0);
            individualRoads.forEach(road => {
                const s = extractSeries(road, activeGranularity, 'congestion');
                const roadColor = getRoadColor(road.road_id, 0.45);
                traces.push({
                    x: s.labels,
                    y: s.values,
                    name: `#${road.road_id} ${road.road_name}`,
                    type: 'scatter',
                    mode: 'lines',
                    line: { color: roadColor, width: 1.3 },
                    hovertemplate: '<b>%{data.name}</b><br>%{x}: %{y:.1f}%<extra></extra>',
                    showlegend: false
                });
            });

            // 2. Highlighted combined "All Roads" average congestion line
            if (allRoadsData) {
                const allCongestion = extractSeries(allRoadsData, activeGranularity, 'congestion');
                traces.push({
                    x: allCongestion.labels,
                    y: allCongestion.values,
                    name: 'All Roads — Average Congestion',
                    type: 'scatter',
                    mode: 'lines+markers',
                    line: { color: '#facc15', width: 3.8 },
                    marker: { size: 6, color: '#f59e0b', line: { color: '#ffffff', width: 1.5 } },
                    hovertemplate: '<b>All Roads (Average)</b><br>%{x}: <b>%{y:.1f}%</b><extra></extra>',
                    showlegend: true
                });
            }

            const title = `Average Congestion ${granularityLabel(activeGranularity)} — All Roads with Combined Average`;
            const layout = basePlotlyLayout(title, xAxisLabel(activeGranularity), 'Congestion (%)', 'closest');
            layout.yaxis.range = [0, 100];
            Plotly.react(chartDiv, traces, layout, PLOTLY_CONFIG);
        } else {
            // Single road selected: colored by road's signature palette color
            const roadCongestion = extractSeries(roadData, activeGranularity, 'congestion');
            const roadColor = getRoadColor(roadData.road_id, 0.85);

            traces.push({
                x: roadCongestion.labels,
                y: roadCongestion.values,
                name: `Congestion % (#${roadData.road_id})`,
                type: 'bar',
                marker: {
                    color: roadColor,
                    line: { color: getRoadColor(roadData.road_id, 1), width: 1.2 }
                }
            });

            if (allRoadsData) {
                const allCongestion = extractSeries(allRoadsData, activeGranularity, 'congestion');
                traces.push({
                    x: allCongestion.labels,
                    y: allCongestion.values,
                    name: 'All Roads Benchmark',
                    type: 'scatter',
                    mode: 'lines',
                    line: { color: 'rgba(255, 255, 255, 0.65)', width: 2, dash: 'dot' }
                });
            }

            const title = `Average Congestion ${granularityLabel(activeGranularity)} — ${roadLabel}`;
            const layout = basePlotlyLayout(title, xAxisLabel(activeGranularity), 'Congestion (%)', 'x unified');
            layout.yaxis.range = [0, 100];
            Plotly.react(chartDiv, traces, layout, PLOTLY_CONFIG);
        }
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

            // If user is currently looking at Data Summary, refresh the view
            if (activeCategory === 'table_data') {
                renderDataSummary();
            }
        } catch (e) {
            console.warn("Dataset metadata fetch warning:", e);
        }
    }

    function renderContributorsChart() {
        if (!aggregatesCache) return;

        const roads = aggregatesCache
            .filter(r => r.road_id !== 0)
            .map(r => ({
                id: r.road_id,
                name: r.road_name,
                congestion: r.avg_congestion_overall ?? 0
            }))
            .sort((a, b) => b.congestion - a.congestion);

        const traces = [{
            labels: roads.map(r => `#${r.id} ${r.name}`),
            values: roads.map(r => r.congestion),
            type: 'pie',
            hole: 0.4,
            sort: false, // Maintain descending rank order
            textinfo: 'percent',
            textposition: 'inside',
            insidetextorientation: 'radial',
            marker: {
                colors: roads.map(r => getRoadColor(r.id, 1)),
                line: { color: '#000000', width: 1.5 }
            },
            hovertemplate: '<b>%{label}</b><br>Average Congestion: <b>%{value:.1f}%</b><br>Corridor Contribution Share: <b>%{percent}</b><extra></extra>'
        }];

        const layout = {
            title: {
                text: 'Congestion Contribution Share by Road Node',
                font: { family: 'Inter, sans-serif', size: 14.5, color: '#E0E0E0' },
                x: 0.02,
                xanchor: 'left',
                y: 0.98,
                yanchor: 'top',
                pad: { b: 12 }
            },
            paper_bgcolor: '#000000',
            plot_bgcolor: '#000000',
            font: { family: 'Inter, sans-serif', size: 11, color: '#8f93a1' },
            margin: { l: 30, r: 30, t: 85, b: 40 },
            showlegend: true,
            legend: {
                font: { size: 10, color: '#8f93a1' },
                bgcolor: 'rgba(0,0,0,0)',
                orientation: 'v',
                x: 1.02,
                y: 0.5,
                yanchor: 'middle'
            },
            hoverlabel: {
                bgcolor: 'rgba(10,13,20,0.95)',
                bordercolor: 'rgba(255,255,255,0.15)',
                font: { family: 'Inter, sans-serif', size: 12, color: '#E0E0E0' }
            },
            autosize: true
        };

        Plotly.react(chartDiv, traces, layout, PLOTLY_CONFIG);
    }

    function renderDataSummary() {
        if (!aggregatesCache || !summaryTableWrapper) return;

        const allRoadsRow = aggregatesCache.find(r => r.road_id === 0);
        const roadRows = aggregatesCache
            .filter(r => r.road_id !== 0)
            .sort((a, b) => a.road_id - b.road_id);

        const formatDate = (d) => {
            if (!d || isNaN(d.getTime())) return 'N/A';
            return d.toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
            });
        };

        const totalRowsFormatted = datasetMetadata.totalRows != null
            ? datasetMetadata.totalRows.toLocaleString('en-US')
            : '487,000+';

        const dateRangeStr = datasetMetadata.startDate && datasetMetadata.endDate
            ? `${formatDate(datasetMetadata.startDate)} — ${formatDate(datasetMetadata.endDate)}`
            : 'Continuous telemetry history';

        const spanDuration = datasetMetadata.totalDays
            ? `${datasetMetadata.totalDays} Days (${(datasetMetadata.totalDays / 30.4).toFixed(1)} Months)`
            : 'Continuous Logging';

        let html = '';

        // 1. Overview metadata grid
        html += '<div class="dataset-meta-grid">';
        
        html += '<div class="dataset-meta-card">';
        html += '<span class="dataset-meta-label">Total Logged Records</span>';
        html += `<span class="dataset-meta-val">${totalRowsFormatted}</span>`;
        html += '<span class="dataset-meta-sub">Continuous telemetry rows in Supabase</span>';
        html += '</div>';

        html += '<div class="dataset-meta-card">';
        html += '<span class="dataset-meta-label">Observation Period</span>';
        html += `<span class="dataset-meta-val">${dateRangeStr}</span>`;
        html += `<span class="dataset-meta-sub">${spanDuration}</span>`;
        html += '</div>';

        html += '<div class="dataset-meta-card">';
        html += '<span class="dataset-meta-label">Monitored Segments</span>';
        html += `<span class="dataset-meta-val">${roadRows.length} Road Nodes</span>`;
        html += '<span class="dataset-meta-sub">Tangerang — Tomang Corridor</span>';
        html += '</div>';

        html += '<div class="dataset-meta-card">';
        html += '<span class="dataset-meta-label">Corridor Speed Average</span>';
        const avgSpeed = allRoadsRow?.avg_current_speed_overall != null
            ? `${allRoadsRow.avg_current_speed_overall.toFixed(1)} km/h`
            : '—';
        const avgCong = allRoadsRow?.avg_congestion_overall != null
            ? `${allRoadsRow.avg_congestion_overall.toFixed(1)}%`
            : '—';
        html += `<span class="dataset-meta-val">${avgSpeed}</span>`;
        html += `<span class="dataset-meta-sub">Average Congestion: ${avgCong}</span>`;
        html += '</div>';

        html += '</div>';

        // 2. Section Header
        html += '<div class="summary-section-title">Road Node Aggregated Performance Ledger</div>';

        // 3. Table
        html += '<div id="summary-table-container"><table class="summary-table">';
        html += '<thead><tr>';
        html += '<th>ID</th><th>Road Name</th>';
        html += '<th>Avg Free Flow</th><th>Avg Current Speed</th><th>Avg Congestion</th>';
        html += '</tr></thead><tbody>';

        if (allRoadsRow) {
            html += '<tr class="all-roads-row">';
            html += '<td>All</td>';
            html += '<td>All Roads (Corridor Average)</td>';
            html += `<td>${allRoadsRow.avg_free_flow_speed_overall != null ? allRoadsRow.avg_free_flow_speed_overall.toFixed(1) : '—'} km/h</td>`;
            html += `<td>${allRoadsRow.avg_current_speed_overall != null ? allRoadsRow.avg_current_speed_overall.toFixed(1) : '—'} km/h</td>`;
            html += `<td>${allRoadsRow.avg_congestion_overall != null ? allRoadsRow.avg_congestion_overall.toFixed(1) : '—'}%</td>`;
            html += '</tr>';
        }

        roadRows.forEach(r => {
            const colorDot = `<span style="display:inline-block; width:8px; height:8px; border-radius:50%; background-color:${getRoadColor(r.road_id, 1)}; margin-right:6px; vertical-align:middle;"></span>`;
            html += '<tr>';
            html += `<td>${colorDot}#${r.road_id}</td>`;
            html += `<td>${r.road_name}</td>`;
            html += `<td>${r.avg_free_flow_speed_overall != null ? r.avg_free_flow_speed_overall.toFixed(1) : '—'} km/h</td>`;
            html += `<td>${r.avg_current_speed_overall != null ? r.avg_current_speed_overall.toFixed(1) : '—'} km/h</td>`;
            html += `<td>${r.avg_congestion_overall != null ? r.avg_congestion_overall.toFixed(1) : '—'}%</td>`;
            html += '</tr>';
        });

        html += '</tbody></table></div>';
        summaryTableWrapper.innerHTML = html;
    }

    // --- Tab event listeners ---
    categoryButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            categoryButtons.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            activeCategory = btn.getAttribute("data-category");

            if (activeCategory === "speed" || activeCategory === "congestion") {
                subTabsContainer.classList.remove("hidden");
                if (roadSelectorRow) roadSelectorRow.style.display = "flex";
            } else {
                subTabsContainer.classList.add("hidden");
                if (roadSelectorRow) roadSelectorRow.style.display = "none";
            }

            renderChart();
        });
    });

    subTabButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            subTabButtons.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            activeGranularity = btn.getAttribute("data-granularity");
            renderChart();
        });
    });

    if (roadSelect) {
        roadSelect.addEventListener("change", () => {
            selectedRoadId = parseInt(roadSelect.value, 10);
            renderChart();
        });
    }

    // --- Initial analytics load ---
    Promise.all([fetchTrafficAggregates(), fetchDatasetMetadata()]).then(() => {
        renderChart();
    });
});
