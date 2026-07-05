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
}

document.addEventListener('DOMContentLoaded', () => {
    // Initialize Map Canvas centered over the core highway corridor
    const map = L.map('traffic-map', {
        zoomControl: false,
        attributionControl: false
    }).setView([-6.1850, 106.8000], 12); 

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 19
    }).addTo(map);

    const trafficVectorGroup = L.layerGroup().addTo(map);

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

    // Interactive state parameters
    let allRecords = [];
    let currentSearch = "";
    let activeStatusFilter = "all";
    let activeLayerFilter = "all";
    let isFirstLoad = true;
    const markerMap = new Map();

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

        document.getElementById('stat-total').innerText = total;
        document.getElementById('stat-macet').innerText = macet;
        document.getElementById('stat-padat').innerText = padat;
        document.getElementById('stat-speed').innerText = `${avgSpeed} km/h`;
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
                    map.flyTo(node.coordinate, 15, { animate: true, duration: 1.0 });
                    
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

    async function fetchAndRenderTraffic() {
        try {
            const client = window.getSupabaseClient();
            if (!client) throw new Error("Supabase authenticated initialization matrix failed.");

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
                polylineGroup.clearLayers();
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

            // 4. Render map elements (markers, bubbles)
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

                    // Outer reachable radius bubble
                    const areaBubble = L.circle(targetPoint, {
                        radius: operationalRadius,
                        color: hexCode,
                        fillColor: hexCode,
                        fillOpacity: 0.1,
                        weight: 1.2,
                        dashArray: '3, 5'
                    });

                    // Core center anchor dot
                    const centerDot = L.circleMarker(targetPoint, {
                        radius: 5,
                        fillColor: '#FFFFFF', 
                        color: hexCode,
                        weight: 2,
                        fillOpacity: 1
                    });

                    const layerInfo = getNodeLayer(coordNode.id);

                    const popupContent = `
                        <div style="font-family:'Inter',sans-serif; padding:2px;">
                            <strong style="color:${layerInfo.color}; font-size:12px;">Node #${coordNode.id} (${layerInfo.name})</strong><br>
                            <strong style="font-size:13px; display:block; margin:4px 0 2px 0; color:#FFF;">${coordNode.road_name}</strong>
                            <div style="margin-top:4px; font-size:11px; color:#A0A0A0;">
                                Status: <strong style="color: ${hexCode}">${status}</strong><br>
                                Current Speed: <strong style="color:#FFF;">${current_speed} km/h</strong><br>
                                Congestion: <strong style="color:#FFF;">${congestion_percentage}%</strong>
                            </div>
                        </div>
                    `;

                    areaBubble.bindPopup(popupContent);
                    centerDot.bindPopup(popupContent);

                    // Mouse hover interactions
                    areaBubble.on('mouseover', function () { this.setStyle({ fillOpacity: 0.2, weight: 2 }); });
                    areaBubble.on('mouseout', function () { this.setStyle({ fillOpacity: 0.1, weight: 1.2 }); });

                    // Clicking marker triggers sidebar highlight and scroll sync
                    const handleMarkerClick = () => {
                        map.flyTo(targetPoint, 15, { animate: true, duration: 1.0 });
                        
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

            // Adjust map view bounding dynamically on initial load
            if (isFirstLoad && allRecords.length > 0) {
                const validCoords = allRecords
                    .filter(r => r.coordinate && Array.isArray(r.coordinate) && r.coordinate.length === 2)
                    .map(r => r.coordinate);
                if (validCoords.length > 0) {
                    map.fitBounds(L.latLngBounds(validCoords), { padding: [40, 40] });
                    isFirstLoad = false;
                }
            }



            // Update stats
            updateStats(allRecords);

            // Render list
            filterAndRenderList();

            const clock = latestFetchedAt ? latestFetchedAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : 'N/A';
            document.getElementById('last-update-tag').innerText = `UPDATED AT ${clock} WIB`;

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
                payload => {
                    console.log('Coordinates change received!', payload);
                    fetchAndRenderTraffic();
                }
            )
            .on('postgres_changes', 
                { event: '*', schema: 'public', table: 'jakarta_traffic_logs' }, 
                payload => {
                    console.log('Traffic logs change received!', payload);
                    fetchAndRenderTraffic();
                }
            )
            .subscribe();
    }

    // --- TABLEAU INTERACTIVE TABS INTEGRATION ---
    const VIZ_BASE_URL = "https://public.tableau.com/views/JakartaTrafficAnalytics/";
    const VIZ_MAP = {
        speed: {
            all: "Avg_CurrentSpeedAllTime",
            date: "Avg_CurrentSpeedperDate",
            day: "Avg_CurrentSpeedperDay",
            hour: "Avg_CurrentSpeedperHour",
            month: "Avg_CurrentSpeedperMonth"
        },
        congestion: {
            all: "Avg_CongestionAllTime",
            date: "Avg_CongestionperDate",
            day: "Avg_CongestionperDay",
            hour: "Avg_CongestionperHour",
            month: "Avg_CongestionperMonth"
        },
        contributors: "CongestionContributors",
        table_data: "TableData"
    };

    let activeCategory = "speed"; // default
    let activeGranularity = "month"; // default

    const vizElement = document.getElementById("tableauViz");
    const subTabsContainer = document.getElementById("sub-tabs-container");

    const categoryButtons = document.querySelectorAll(".category-tabs .tab-btn");
    const subTabButtons = document.querySelectorAll(".sub-tabs .sub-tab-btn");

    function updateTableauViz() {
        if (!vizElement) return;
        
        let viewSlug = "";
        if (activeCategory === "speed" || activeCategory === "congestion") {
            viewSlug = VIZ_MAP[activeCategory][activeGranularity];
        } else {
            viewSlug = VIZ_MAP[activeCategory];
        }
        
        const newSrc = `${VIZ_BASE_URL}${viewSlug}`;
        
        // Only update if the URL actually changed to prevent redundant reloads
        if (vizElement.getAttribute("src") !== newSrc) {
            vizElement.setAttribute("src", newSrc);
            console.log("Updating Tableau visualization source to:", newSrc);
        }
    }

    categoryButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            // Remove active class from all buttons
            categoryButtons.forEach(b => b.classList.remove("active"));
            
            // Add active class to clicked button
            btn.classList.add("active");
            activeCategory = btn.getAttribute("data-category");

            // Show or hide sub-tabs based on category selection
            if (activeCategory === "speed" || activeCategory === "congestion") {
                subTabsContainer.classList.remove("hidden");
            } else {
                subTabsContainer.classList.add("hidden");
            }

            updateTableauViz();
        });
    });

    subTabButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            // Remove active class from all sub-buttons
            subTabButtons.forEach(b => b.classList.remove("active"));
            
            // Add active class to clicked button
            btn.classList.add("active");
            activeGranularity = btn.getAttribute("data-granularity");

            updateTableauViz();
        });
    });
});

