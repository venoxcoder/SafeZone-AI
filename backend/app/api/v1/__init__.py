from fastapi import APIRouter

from app.api.v1 import admin, admin_geo, auth, citizens, mahallas, officer, reports, territory, users

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(users.router, prefix="/users", tags=["users"])
api_router.include_router(citizens.router, prefix="/citizens", tags=["citizens"])
api_router.include_router(reports.router, tags=["reports"])
api_router.include_router(mahallas.router, prefix="/mahallas", tags=["mahallas"])
api_router.include_router(officer.router, prefix="/officer", tags=["officer"])
api_router.include_router(territory.router, prefix="/officer/territory", tags=["territory"])
api_router.include_router(admin.router, prefix="/admin", tags=["admin"])
api_router.include_router(admin_geo.router, prefix="/admin", tags=["admin-geo"])
