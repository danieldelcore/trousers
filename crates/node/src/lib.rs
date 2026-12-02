use napi_derive::napi;

#[napi]
pub fn compile(
    file: String,
    source: String,
    loader: Option<String>,
) -> napi::Result<Option<String>> {
    match trousers_compiler::compile(&file, &source, loader.as_deref()) {
        Ok(None) => Ok(None),
        Ok(Some(module)) => serde_json::to_string(&module)
            .map(Some)
            .map_err(|error| napi::Error::from_reason(error.to_string())),
        Err(diagnostic) => {
            let result = serde_json::json!({ "diagnostic": diagnostic });
            Ok(Some(result.to_string()))
        }
    }
}
