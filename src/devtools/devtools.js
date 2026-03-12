// Register the devtools panel for API Redirector
try {
    chrome.devtools.panels.create(
        'API Redirector',
        'assets/icons/icon16.png',
        'src/devtools/devtools-panel.html',
        function(panel) {
            console.log('API Redirector DevTools panel created successfully');
            
            // Optional: Handle panel show/hide events
            panel.onShown.addListener(function(window) {
                console.log('API Redirector panel shown');
            });
            
            panel.onHidden.addListener(function() {
                console.log('API Redirector panel hidden');
            });
        }
    );
} catch (error) {
    console.error('Failed to create DevTools panel:', error);
}
