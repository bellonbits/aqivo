use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use rand_core::OsRng;
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::AppError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProductRole {
    Owner,
    Admin,
    Finance,
    Agent,
    Viewer,
}

impl ProductRole {
    pub fn has_permission(&self, perm: &str) -> bool {
        match self {
            ProductRole::Owner | ProductRole::Admin => true,
            ProductRole::Finance => matches!(
                perm,
                "finance:read" | "finance:write" | "invoice:approve" | "reports:read"
            ),
            ProductRole::Agent => matches!(
                perm,
                "case:read" | "case:write" | "case:approve" | "finance:read"
            ),
            ProductRole::Viewer => perm.ends_with(":read"),
        }
    }
}

/// Product-scoped JWT claims. A token minted for `aud = "flowpilot"` is rejected by `analytics` or `store`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProductClaims {
    pub sub: Uuid,
    pub org_id: Uuid,
    pub session_id: Uuid,
    pub aud: String,
    pub role: ProductRole,
    pub exp: i64,
    pub iat: i64,
}

pub fn hash_password(password: &str) -> Result<String, AppError> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| AppError::Internal(e.to_string()))
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

pub fn mint_product_token(
    user_id: Uuid,
    org_id: Uuid,
    session_id: Uuid,
    product_aud: &str,
    role: ProductRole,
    secret: &[u8],
    ttl_minutes: i64,
) -> Result<String, AppError> {
    let now = Utc::now();
    let claims = ProductClaims {
        sub: user_id,
        org_id,
        session_id,
        aud: product_aud.to_string(),
        role,
        iat: now.timestamp(),
        exp: (now + Duration::minutes(ttl_minutes)).timestamp(),
    };
    encode(&Header::default(), &claims, &EncodingKey::from_secret(secret))
        .map_err(|e| AppError::Internal(e.to_string()))
}

pub fn verify_product_token(
    token: &str,
    expected_product_aud: &str,
    secret: &[u8],
) -> Result<ProductClaims, AppError> {
    let mut validation = Validation::default();
    validation.set_audience(&[expected_product_aud]);
    decode::<ProductClaims>(token, &DecodingKey::from_secret(secret), &validation)
        .map(|d| d.claims)
        .map_err(|_| AppError::Unauthorized("Invalid or expired product session token".into()))
}

pub fn require_permission(claims: &ProductClaims, permission: &str) -> Result<(), AppError> {
    if claims.role.has_permission(permission) {
        Ok(())
    } else {
        Err(AppError::Forbidden(format!(
            "Role {:?} lacks permission '{}'",
            claims.role, permission
        )))
    }
}
