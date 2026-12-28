// The index and links are built from Blood signatures at site generation time.
const search = document.querySelector('#lookup');
const topics = document.querySelector('#topics');
const results = document.querySelector('#results');
const entries = [...results.querySelectorAll('a')];

function followLegacyLink() {
    const hash = location.hash;
    if (!hash || document.getElementById(hash.slice(1))) return;
    const target = entries.find(a => a.hash === hash)
        || [...document.querySelectorAll('.packages a')].find(a => '#' + a.textContent.toLowerCase() === hash);
    if (target && target.pathname !== location.pathname) location.replace(target.href);
}

function filter() {
    const query = search.value.trim().toLowerCase();
    topics.hidden = !!query;
    results.hidden = !query;
    let count = 0;
    for (const link of entries) {
        link.hidden = !(link.textContent + ' ' + link.dataset.fields).toLowerCase().includes(query);
        if (!link.hidden) count++;
    }
    results.firstElementChild.textContent = count === 1 ? '1 result' : count + ' results';
}

followLegacyLink();
window.addEventListener('hashchange', followLegacyLink);
search.hidden = false;
search.addEventListener('input', filter);
search.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !results.hidden) results.querySelector('a:not([hidden])')?.click();
});
filter();
