using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Infrastructures.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddCollectionBanner : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "banner_media_file_id",
                table: "collections",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_collections_banner_media_file_id",
                table: "collections",
                column: "banner_media_file_id");

            migrationBuilder.AddForeignKey(
                name: "fk_collections_media_files_banner_media_file_id",
                table: "collections",
                column: "banner_media_file_id",
                principalTable: "media_files",
                principalColumn: "id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_collections_media_files_banner_media_file_id",
                table: "collections");

            migrationBuilder.DropIndex(
                name: "ix_collections_banner_media_file_id",
                table: "collections");

            migrationBuilder.DropColumn(
                name: "banner_media_file_id",
                table: "collections");
        }
    }
}
