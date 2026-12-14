"""Guards for URLs that come from users or from an AI agent."""

import ipaddress
import socket
from urllib.parse import urljoin, urlparse

import requests


def is_public_url(url: str) -> bool:
    """True only for http(s) URLs that resolve to public internet addresses."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    try:
        infos = socket.getaddrinfo(parsed.hostname, None)
    except (socket.gaierror, UnicodeError):
        return False
    return all(ipaddress.ip_address(info[4][0].split("%")[0]).is_global for info in infos)


def fetch_public_page(url: str, max_redirects: int = 4) -> requests.Response:
    """GET a page, re-checking every redirect target."""
    for _ in range(max_redirects + 1):
        if not is_public_url(url):
            raise ValueError("Only public web addresses can be read.")
        response = requests.get(
            url,
            timeout=10,
            headers={"User-Agent": "Mozilla/5.0 (compatible; DeepDiveAI/1.0)"},
            allow_redirects=False,
        )
        if not response.is_redirect:
            response.raise_for_status()
            return response
        url = urljoin(url, response.headers["location"])
    raise ValueError("Too many redirects.")
