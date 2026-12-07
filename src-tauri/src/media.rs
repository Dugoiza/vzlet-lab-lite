use std::borrow::Cow;
use tauri::http::{
    header::{ACCEPT_RANGES, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, RANGE},
    HeaderValue, Request, Response, StatusCode,
};

fn byte_range(header: &str, length: usize) -> Option<(usize, usize)> {
    let (first, last) = header.strip_prefix("bytes=")?.split_once('-')?;
    let maximum = length.checked_sub(1)?;
    let integer = |s: &str| {
        if !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit()) {
            s.parse::<usize>().ok()
        } else {
            None
        }
    };
    if first.is_empty() {
        let suffix = integer(last)?;
        return (suffix > 0).then_some((length.saturating_sub(suffix), maximum));
    }
    let start = integer(first)?;
    let end = if last.is_empty() { maximum } else { integer(last)?.min(maximum) };
    (start <= end).then_some((start, end))
}

// Tauri's bundled-asset protocol returns a whole file by default. WebView2
// needs real byte ranges to seek straight to an MP4 chapter while offline.
pub fn serve_mp4(request: Request<Vec<u8>>, response: &mut Response<Cow<'static, [u8]>>) {
    if response.status() != StatusCode::OK
        || !request.uri().path().ends_with(".mp4")
        || response.body().get(4..8) != Some(b"ftyp")
    {
        return;
    }
    let length = response.body().len();
    let headers = response.headers_mut();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("video/mp4"));
    headers.insert(ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    headers.insert(CONTENT_LENGTH, HeaderValue::from(length));
    let Some(header) = request.headers().get(RANGE) else { return };
    let range = header.to_str().ok().and_then(|s| byte_range(s, length));
    if let Some((start, end)) = range {
        let partial = match response.body() {
            Cow::Borrowed(bytes) => Cow::Borrowed(&bytes[start..=end]),
            Cow::Owned(bytes) => Cow::Owned(bytes[start..=end].to_vec()),
        };
        *response.body_mut() = partial;
        *response.status_mut() = StatusCode::PARTIAL_CONTENT;
        let headers = response.headers_mut();
        headers.insert(CONTENT_LENGTH, HeaderValue::from(end - start + 1));
        headers.insert(CONTENT_RANGE, format!("bytes {start}-{end}/{length}").parse().unwrap());
    } else {
        *response.status_mut() = StatusCode::RANGE_NOT_SATISFIABLE;
        *response.body_mut() = Cow::Borrowed(&[]);
        let headers = response.headers_mut();
        headers.insert(CONTENT_LENGTH, HeaderValue::from_static("0"));
        headers.insert(CONTENT_RANGE, format!("bytes */{length}").parse().unwrap());
    }
}

#[cfg(test)]
mod tests {
    use super::byte_range;
    #[test]
    fn ranges_for_videos() {
        for (header, expected) in [
            ("bytes=10-14", Some((10, 14))), ("bytes=10-", Some((10, 99))),
            ("bytes=-4", Some((96, 99))), ("bytes=-500", Some((0, 99))),
            ("bytes=95-120", Some((95, 99))), ("bytes=105-", None),
            ("bytes=-0", None), ("bytes=5-2", None), ("bytes=-", None),
        ] {
            assert_eq!(byte_range(header, 100), expected);
        }
        assert_eq!(byte_range("bytes=0-1", 0), None);
    }
}
