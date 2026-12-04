if (navigator.clipboard) {
    for (const snippet of document.querySelectorAll('.snippet')) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'copy';
        button.textContent = 'Copy';
        let timer;
        button.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(
                    snippet.querySelector('code').textContent,
                );
                button.textContent = 'Copied';
            } catch {
                button.textContent = 'Could not copy';
            }
            clearTimeout(timer);
            timer = setTimeout(() => {
                button.textContent = 'Copy';
            }, 1600);
        });
        snippet.querySelector('.snippet-bar').append(button);
    }
}
